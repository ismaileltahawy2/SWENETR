# SWENETR — Daily Progress Report

**Purpose:** Give the owner a reproducible view of real progress without overstating implementation, test coverage or production readiness. Update this report daily and retain dated reports in this file or append a dated snapshot below.

## Reporting rules

- Report the date/time, active branch, latest commit, and observed CI result.
- Show **overall completion %** and **completion % by workstream**. Calculate from the weights below and evidence-backed task status, not intuition.
- Completion credit per deliverable: `NOT STARTED = 0%`, `IN PROGRESS = 25%`, `CODED = 50%`, `TESTED = 75%`, `PRODUCTION VERIFIED = 100%`.
- A task marked `BLOCKED` receives only the credit of independently completed/evidenced stages; the blocker itself is not progress. A green CI run is not production verification.
- Keep each deliverable atomic and link evidence (commit, tests, CI run, review, or authenticated end-to-end proof). Recalculate when scope/weights change and record the change.
- If the task inventory has not yet been reconciled against the active branch, use **Baseline pending audit** instead of inventing a project percentage.
- Never imply that a helper test proves a complete server/database workflow; distinguish unit tests, schema tests, D1 integration, authenticated end-to-end and production verification.
- Mention only verified changes as completed. List remaining blockers and the next tasks whose dependencies are satisfied.
- Keep zero-cash/free-tier-first constraints; do not imply deployment, production migration, merging, money movement or payout authorization.

## Weighted workstream inventory

The weights are the initial reporting baseline and must be broken into concrete deliverables in the active task inventory. They sum to 100%.

| Workstream | Weight |
|---|---:|
| Security, identity, access control, CI and migration integrity | 20% |
| Commerce schema, product identity, orders, inventory and state invariants | 20% |
| Commission components, TAHAWY, isolated ledgers, reserves and reconciliation | 20% |
| Stockout referral, exact-match Association, notifications and reward eligibility | 15% |
| Private owner/developer control center and owner-only Budget Surplus | 10% |
| Merchant/customer UX, Arabic/RTL, accessibility and operational reporting | 5% |
| Legal/accounting readiness, provider integrations and approved expansion gates | 10% |
| **Total** | **100%** |

For each workstream, compute its percentage as the weighted average of its concrete deliverables' evidence-backed status credits. Overall completion is the sum of each workstream's percentage multiplied by its weight. If a workstream has not yet been decomposed into deliverables, report the overall baseline as pending audit rather than treating the category name itself as a completed task.

## Daily report template

### [YYYY-MM-DD] — SWENETR daily checkpoint

- **Active branch:** `fix/commission-reserve-terminal-states` (update if changed)
- **Commit:** `<full SHA>`
- **CI:** `<success / failed / running / not checked>` — link to the exact run
- **Overall completion:** `<NN% or Baseline pending audit>`
- **Confidence:** `<high / medium / low>`, with one-line reason

| Workstream | Weight | Completion | Evidence / current blocker |
|---|---:|---:|---|
| Security, access, CI, migrations | 20% | Pending audit | |
| Commerce data/order/inventory | 20% | Pending audit | |
| Commission/TAHAWY/reconciliation | 20% | Pending audit | |
| Stockout referral/Association | 15% | Pending audit | |
| Owner control center | 10% | Pending audit | |
| UX/RTL/accessibility/reports | 5% | Pending audit | |
| Legal/integrations/expansion gates | 10% | Pending audit | |

**Verified work completed today**
- [ ] Change + commit/evidence:
- [ ] Tests actually run + result:
- [ ] CI result + run link:

**Failures and blockers**
- [ ] Exact failure and source:
- [ ] Safety/architecture constraint that must remain intact:

**Next dependency-ready tasks**
1. 
2. 
3. 

**Human intervention required?** `No` / `Yes — specify the exact decision or permission needed.`

## First baseline note — 2026-10-26

**Overall completion: Baseline pending audit.** The active branch has recent verified changes, including the exact-product eligibility helper and its unit tests, and the latest known CircleCI result for commit `7115cfe9b2bd7952a6f1e535ed5fb650a987e956` was successful. Those facts do not quantify the full project because the weighted deliverable inventory has not yet been reconciled against all current source, migrations, test coverage and outstanding architecture gates. The new stockout policy is not yet a fully enforced end-to-end server/D1 workflow; notifications, durable event limits, immutable route handling and product hiding remain implementation tasks.


## Corrected owner decision — 2026-10-26

- The user chooses between converting eligible TAHAWY directly to SWENETR, or converting eligible TAHAWY directly to local/home currency.
- SWENETR is hold-only once credited: no conversion from SWENETR to any currency and no conversion back to TAHAWY.
- The previous report wording offering local-currency or transaction-currency conversion of SWENETR is superseded. Implementation remains pending audit; project completion remains **baseline pending audit**.


## Owner decision: future SWENETR mining — 2026-10-26

- **Approved direction:** future SWENETR digital currency/mining against eligible TAHAWY from completed transactions, sales commissions and qualifying referrals.
- **Deferred:** no mining or issuance until a legally suitable method and structure are found and reviewed.
- **Planned rule:** 100,000,000 eligible TAHAWY units per planned SWENETR mining unit, with remainder preserved. This does not define a fiat exchange rate or guarantee value.
- **Historical rule superseded by the 2026-10-26 owner decision:** buying and selling SWENETR remain prohibited. A conditional future route at the 100-unit accumulation threshold to the live-currency wallet may be considered only after legal/accounting/tax/security and explicit owner-approval gates; no mining/issuance or real-money settlement is enabled before those gates pass.
- **Implementation status:** future requirement documented; mining/issuance is not implemented. Overall project completion remains **baseline pending audit**.



## Owner decision: future SWENETR mining + separate Budget Surplus valuation line — 2026-10-26

- SWENETR is a future digital currency mined/issued against eligible TAHAWY from completed transactions, sales commissions and qualifying referrals; mining/issuance is deferred pending a lawful method.
- Planned ratio: 100,000,000 eligible TAHAWY per planned SWENETR unit. This is not an FX rate or a guarantee of fiat value.
- Buying/selling SWENETR is prohibited. The later owner decision allows only a conditional future 100-unit threshold route to a live-currency wallet after approval gates; SWENETR is not equal to any live currency or its smallest unit.
- A separate owner-only Budget Surplus line is required to record the live-currency valuation associated with aggregation activity in TAHAWY units, using a formula still to be defined and approved. This is not part of customer wallets and must not be described as SWENETR backing without separate approval.
- Implementation remains pending design, legal/accounting review and tests; project completion remains **baseline pending audit**.


## Owner correction — independent aggregation financial book — 2026-10-26

The original-currency amount associated with TAHAWY units selected for the future SWENETR path must be recorded in a **dedicated financial book**, not in Budget Surplus. This supersedes the earlier report wording that placed this aggregation valuation in a separate Budget Surplus line.

Required record: exact TAHAWY quantity; original source amount and currency code; source event/entitlement reference; and, where relevant, the actual FX quote/rate metadata and currency minor-unit rules. Any planned SWENETR units remain a separate deferred field/reference and are not a fiat valuation.

Keep this book separate from Budget Surplus, customer wallets, merchant balances, commission/referral/Association ledgers and ordinary operating budget. Do not claim backing, reserves, cash custody or market value based on the original-currency amount. Mining/issuance remains deferred pending lawful method, legal/accounting/tax/security review and explicit owner approval.

**Implementation status:** documentation decision recorded; schema and runtime enforcement still require audit and tests. Do not report the book as implemented until verified.


## Work checkpoint — architecture-ordered plan and owner decision (2026-10-26)

- **Completed:** recorded the owner-approved rule that buying/selling SWENETR is prohibited, while a future conditional threshold option at 100 planned units may offer a separately approved live-currency-wallet route. Mining/issuance and real-money settlement remain disabled until all legal/accounting/tax/security and explicit owner-approval gates pass.
- **Completed:** added an architecture-ordered execution sequence to `docs/SWENETR-MASTER-PLAN.md` and a prioritized P0/P1/P2 task queue to `docs/EXECUTION-REGISTER.md`.
- **Completed:** updated the TAHAWY/SWENETR wallet, commission entitlement and currency-conversion boundary docs to distinguish the future threshold route from prohibited buying/selling and to preserve the dedicated aggregation book outside Budget Surplus.
- **Verified:** GitHub file updates returned commit SHAs; latest CircleCI status must still be checked against the final resulting branch head. Documentation changes are not implementation evidence.
- **Not yet verified:** a dedicated aggregation-book migration/runtime handler; actual threshold-choice UI; any live-currency settlement; any SWENETR issuance; complete Worker/D1 end-to-end acceptance.
- **Next priority:** inspect current CI and reproduce the current branch's highest-priority code/test failure, especially conversion validation and commission-reserve terminal-state regressions. Fix one reproducible issue at a time and preserve the invariant under test.
- **Status:** documentation roadmap updated; code execution remains subject to current CI and source-level verification. Overall project completion remains **baseline pending audit**.


## 2026-10-27 — Merchant dashboard security assertion fixed

- **Verified code/test commit:** [`01f6437767db7d324b6e2c18e671afde48a500c7`](https://github.com/ismaileltahawy2/SWENETR/commit/01f6437767db7d324b6e2c18e671afde48a500c7)
- **CI:** CircleCI [#1859](https://circleci.com/gh/ismaileltahawy2/SWENETR/1859), `ci/circleci: verify` = **success** for that exact commit.
- **Completed:** corrected the dashboard test to check the actual qualified merchant-owner SQL predicates while preserving the authenticated user binding and order ownership assertions. The implementation SQL was not weakened.
- **Still open:** project-wide completion remains **Baseline pending audit**; this single green CI result is not production acceptance and does not close the wider P0 Worker/D1, migration, authorization and concurrency audit.
- **Next dependency-ready priority:** continue the documented P0 review of local Worker/D1 integration, migration-chain repeatability, and authorization/idempotency/concurrency failure cases. Do not activate payouts, settlement or SWENETR issuance.
- **Hours:** no reliable elapsed-hours measurement is available from the tool activity; do not add an invented increment to the historical 312-hour baseline. Track only when measured.


## 2026-10-27 — P0-A initial schema-to-UI inventory

- **Branch:** `fix/commission-reserve-terminal-states`
- **Branch head after inventory commit:** `d9d3b369241a8789b9b9358db168c5de3fa966ce`
- **Documentation commit:** [`d9d3b369241a8789b9b9358db168c5de3fa966ce`](https://github.com/ismaileltahawy2/SWENETR/commit/d9d3b369241a8789b9b9358db168c5de3fa966ce)
- **Completed:** added [`docs/P0-SCHEMA-TO-UI-INVENTORY.md`](https://github.com/ismaileltahawy2/SWENETR/blob/fix/commission-reserve-terminal-states/docs/P0-SCHEMA-TO-UI-INVENTORY.md), mapping observed commerce/order, commission, Budget Surplus, TAHAWY, product identity/stockout, and security schema/helper/test files with explicit evidence limits.
- **Important finding:** legacy 50/40/10 calculation remains alongside the new 50/20/20/10 component path. The helper comments say compatibility is retained until all consumers and persisted schema are migrated atomically. This is a call-site audit item, not a reason to change the split helper in isolation.
- **Tests executed in this documentation pass:** none. The GitHub source-reading tools do not execute Bun tests or local Worker/D1. Do not mark this change tested.
- **CI:** current CircleCI status for this branch head has not been verified in this pass; GitHub Actions status is not a substitute for the branch's CircleCI result.
- **Overall completion:** Baseline pending audit; the task inventory is not yet fully decomposed and end-to-end evidence is incomplete.
- **Next task:** verify the exact CircleCI run for the current branch head, then execute/inspect the P0 migration-chain and local Worker/D1 evidence; continue one reproducible failure at a time.
- **Hours:** no measured elapsed-hours figure is available; do not invent an increment over the historical 312-hour baseline.


## 2026-10-27 — P0-A follow-up policy/API trace

- **Completed:** inspected the owner project-share exception handler, TAHAWY aggregation status/choice endpoints, related schema migrations, and targeted tests; extended the inventory with evidence-based open gaps.
- **Finding 1 — project-share exception:** the endpoint is owner-authorized and audited, but it only updates policy metadata. No complete owner-only disposition workflow or corresponding rendered UI control was established in this pass. Do not count this requirement as complete.
- **Finding 2 — TAHAWY choices:** the current API deliberately rejects `direct_live_currency`; the status endpoint marks the SWENETR denomination unresolved and disables the threshold choice. This is fail-closed, but the requested threshold-level choice flow remains unfinished.
- **Safety decision:** no guard was removed and no financial behavior was activated. Next design the separate owner disposition and threshold-level choice ledgers, including source reservation, audit, idempotency, reversals, currency context, and UI contracts.
- **Tests executed:** none. This is static code/schema/test inspection, not a passing test run.
- **CI:** latest CircleCI run remains unverified. GitHub Actions query returned zero workflow runs for this branch, which does not establish CircleCI status.
- **Next task:** complete the UI/API/schema/test trace for these two financial policy gaps, then establish an executable local or CI test result before changing runtime behavior.
- **Hours:** no measured duration available; cumulative tracked total remains unadjusted from the historical 312-hour baseline.


## 2026-10-27 — UI policy mismatch corrected

- **Code change:** updated `src/routes/dashboard.tsx` so the merchant product-price hint describes the approved 1% commission split as 50% project / 20% registration-referral tree / 20% sale referral / 10% Association, replacing stale 50/40/10 wording.
- **Regression guard added:** `tests/commission-policy-ui-copy.test.ts` checks all four component labels and rejects the old `50/40/10` copy.
- **Commits:** [UI correction](https://github.com/ismaileltahawy2/SWENETR/commit/4a0261dfc3b072774533d16e65a4097ceeabac3e) · [regression test](https://github.com/ismaileltahawy2/SWENETR/commit/3a7cc0291558a9673166ee531eff88cf0f2956bd).
- **Verification status:** source was re-read before editing and the expected old copy was required to exist before replacement. Bun tests, lint, typecheck, and build have **not** been run in this environment.
- **Architecture clarification:** `src/routes/developer.tsx` does contain the owner policy control and private Budget Surplus UI. The project-share flag remains metadata-only; a financial disposition path is still missing. The direct-live-currency TAHAWY choice remains intentionally fail-closed pending its separate threshold-level ledger/design.
- **Next task:** inspect CircleCI evidence for the latest commit; if unavailable, continue static migration/contract audit without representing unexecuted tests as passing.
- **Hours:** no reliable duration measurement; do not invent an increment to the historical 312-hour baseline.


### CI access check — 2026-10-27

- The CircleCI branch page fetch returned `login_required`; no authenticated run details were available in this review.
- The GitHub Actions API returned zero workflow runs for `fix/commission-reserve-terminal-states`; this does not indicate CircleCI pass/fail.
- Therefore the UI-copy regression test and full verification pipeline remain **not run / unverified**, not passed.


### 2026-10-27 — Referral settlement path audit

- Reviewed the order fulfillment path in `src/lib/api/commerce.functions.ts` and the versioned 50/20/20/10 allocation helper/schema.
- Confirmed: fulfillment computes the fixed split, writes four exact TAHAWY component accruals, and holds the combined referral-tree + transaction-referral 40% in a reserve pending attribution verification.
- Static search of that API file found no write to `referral_tree_rewards` or `transaction_referral_rewards` in the fulfillment path; only a read of referral-tree reward records was found. This is not proof that no other module writes them, so a repository-wide call-site trace remains required.
- **Implementation status:** safe hold exists; beneficiary-level referral allocation/settlement is not proven complete. Do not enable payouts or count these rewards as settled.
- **Verification:** static source review only. No Bun tests or local D1 execution occurred.


### 2026-10-27 — Referral ancestry and stockout orchestration trace

- Corrected the scope of the referral gap: registration-code ancestry is already implemented in `registerAccount` as an atomic account/session/verified-edge flow, with a rollback guard. Preserve it.
- Confirmed remaining gap: order fulfillment does not write `referral_tree_rewards` or `transaction_referral_rewards`; it keeps the combined 40% referral amount reserved while pure distribution helpers await verified inputs.
- Confirmed stockout route migrations and pure eligibility helpers exist, but no stockout-route creation/notification handler was found in the current API module.
- Updated the architecture inventory with the safe implementation sequence. No runtime financial code was changed because attribution evidence, route orchestration, atomicity, conservation, and reversal tests must be implemented as one reviewed workflow.
- Tests remain unexecuted; no new pass is claimed.


### 2026-10-27 — Added fail-closed registration ancestry resolver; found reserve reclassification dependency

- Added pure helper `src/lib/commerce/referral-ancestry.ts` and regression cases in `tests/referral-ancestry.test.ts`: verified-only traversal, root-to-leaf ordering, no-referral handling, nonverified-edge rejection, duplicate child edge rejection, cycle detection, and maximum-depth enforcement.
- Source-only review exposed a settlement blocker: fulfillment holds the entire combined 40% referral pool in one reserve, while aggregate conservation triggers count reward rows and reserves together regardless of reserve status. Adding beneficiary reward rows without an atomic reclassification contract would double-count and fail the cap.
- Left payout and reserve guards unchanged. Next step is design/test the single-count accounting transition for held reserve → beneficiary reward/surplus with idempotency and reversal controls, then integrate verified ancestry. Stockout route orchestration remains separate.
- Test files were added but not run here; no passing test or current CI result is claimed.


### 2026-10-27 — Referral settlement design gate documented

- Added `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md` to specify the atomic reserve reclassification contract, the separate 20% component caps, shared 40% conservation, idempotency, rollback, and held-only entitlement boundary.
- The design explicitly blocks payout activation and warns against weakening existing guards. It requires the reserve, reward, surplus, and conservation-trigger changes to be designed and tested together.
- Current active branch head at this checkpoint: `f73883ba77e353a610ae0812d0be9957246442ed`.
- Verification: source files and commits were re-read through GitHub. Bun tests, lint, typecheck, migration execution, and CI were not run from this environment; no test success is claimed.


### 2026-10-27 — New regression cases

- Added two regression cases to `tests/commission-reserve-terminal-states.test.ts` covering both insertion orders for a referral reserve and reward rows, plus a surplus entry attempt.
- These tests are committed but have not been executed. GitHub Actions returned no workflow runs for the latest commit; CircleCI status is not verified.


### 2026-10-27 — Stockout route orchestration contract documented

- Added `docs/P1-STOCKOUT-ROUTE-ORCHESTRATION.md` based on migrations `0108`–`0115` and the pure stockout eligibility helper.
- Documented server authorization, trusted persisted eligibility evidence, contiguous attempts, idempotency, atomic route + notification creation, rollback on notification failure, and third-attempt hide behavior.
- Added two referral-pool conservation regression cases to `tests/commission-reserve-terminal-states.test.ts` covering both reserve/reward insertion orders and a surplus attempt.
- These tests remain unexecuted. GitHub Actions has no workflow run for the recent commits; CircleCI status remains unverified. No test pass is claimed.


### 2026-10-27 — Stockout idempotent replay authorization hardening

- Source review found that `createStockoutReferral` checked the idempotency key and product IDs but did not confirm that the replaying merchant owned the original route. Updated both normal replay and exception/retry lookup to require `original_merchant_id === actor.id` before returning route details.
- Updated `docs/P1-STOCKOUT-ROUTE-ORCHESTRATION.md` to accurately record that a server-side route handler already exists and to list remaining API-level verification gaps.
- Source was re-read after the change. Bun tests, lint, typecheck, and CI have not been run; no pass is claimed.


### 2026-10-27 — Enforce merchant-only stockout receivers

- Added migration `0116_stockout_receiver_must_be_merchant.sql` with a database trigger requiring the receiving product to belong to a user whose role is `merchant`.
- Updated the stockout candidate query and create handler to apply the same role requirement.
- Added a regression test for a supplier-owned matching product; it asserts the route insert is rejected.
- These source changes have not been executed with Bun/SQLite in this environment. No passing test, lint, typecheck, build, or CI status is claimed.


### 2026-10-27 — Keep stockout candidate options aligned with route limits

- Candidate lookup now returns an empty list after the third recorded route and excludes merchants already used for the same origin product.
- This aligns UI options with existing SQL guards and reduces avoidable rejected attempts; route creation and database guards remain authoritative.
- Runtime tests and CI remain unverified.


### 2026-10-27 — Atomic rollback guard for stockout route batches

- Hardened `createStockoutReferral` with a NOT NULL sentinel statement inside the same database batch. If the route status, both distinct recipient notifications, or the third-attempt origin-listing hide is incomplete, the sentinel fails and forces the batch to roll back rather than returning a failure while leaving partial records behind.
- For attempt 3, the commit guard also checks that the origin product is actually paused, hidden (`deleted_at IS NOT NULL`), and still has zero stock.
- This addresses the D1 behavior where conditional statements may affect zero rows without automatically aborting the batch.
- Source was re-read after commit; Bun tests, lint, typecheck, build, and CI have not been run.

- Added a migration-level regression case simulating a route batch with only one recipient notification; it asserts the NOT NULL commit sentinel rolls back both the route and notification rows. The test is committed but has not been run.

- Tightened the atomicity regression fixture so the route is already in `restock_notified` state before the sentinel runs; the expected rollback now isolates the missing second-recipient notification rather than also failing the status condition. Runtime execution remains pending.

- Hardened both stockout idempotency replay paths: a prior route is now reported as successful only when it has the expected completed status, exactly two recipient notifications, and—on attempt three—the origin listing is verifiably hidden. Incomplete existing rows now fail closed and require review. Source changes committed; runtime tests remain pending.


- Added additive migration `0117_stockout_route_notification_status_guard.sql` so the database rejects a `created` → `restock_notified` transition unless both distinct merchant recipients already have durable notifications. Updated migration fixtures to create notifications for valid transitions and added a regression test for the missing-notifications case. Runtime tests remain pending.


- Added migration `0118_stockout_notifications_are_append_only.sql`: stockout notification identity/content cannot be reassigned or edited and audit records cannot be deleted; `read_at` remains mutable. Added regression assertions and adjusted the incomplete-batch fixture to use a partial notification set without deleting audit data. Bun tests and CI are still unverified.


- Review identified that migration 0118's notification immutability/deletion triggers were broader than intended and could affect unrelated notification types. Added migration `0119_scope_notification_audit_guards.sql` to recreate them only for route-linked `stockout_referral` rows, with the guard scoped to route-linked stockout notifications. The current notification table only permits stockout-referral rows, so an unrelated-system-row fixture is not schema-valid and was removed. Earlier migration history remains intact; runtime tests are still unexecuted.


- Static review checkpoint (2026-10-27): rechecked `0103_referral_rewards_share_pool_conservation.sql`; its leading `+` characters are valid SQL arithmetic operators, not patch artifacts, so no migration edit was made. Confirmed Budget Surplus entries have immutable update/delete guards in `0063`, while `0104` enforces the shared referral cap on inserts. No settlement implementation or payout was enabled. The next gated step remains trusted server-side ancestry and transaction-route evidence resolvers, followed by a jointly designed atomic reserve reclassification contract. Runtime tests remain unexecuted.

- 2026-10-27: Specified a proposed append-only stockout-route-to-fulfilled-order evidence contract in `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`. It remains design-only; no migration or runtime resolver was added. Bun/SQLite tests and CI remain unexecuted in this environment.

- 2026-10-27 follow-up review: documented that `placeOrder` currently has no stockout route ID and that fulfillment reserves the aggregate referral share before route-specific attribution. Added a six-step integration gate and regression-test matrix to `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`. No API/schema/reward writer changed; runtime tests and CI remain unexecuted.

- Design refinement: split route linkage into an immutable order-time route-intent record and a separate fulfilled-sale evidence record. This avoids treating a pending order as completed evidence or requiring a mutable audit row; implementation remains gated on the full atomic integration and tests.

- 2026-10-27 order-state review: confirmed `0012_allocated_order_cannot_be_cancelled.sql` rejects cancellation after commission allocation. Documented that route intent/evidence must preserve this terminal-state guard and that future refunds/returns require explicit compensating ledger events, not ordinary cancellation. No runtime behavior changed; tests/CI remain unexecuted.

- 2026-10-27 order-creation gate review: `placeOrder` idempotency compares the current order payload but has no stockout route identifier. The referral settlement design now explicitly requires the route ID to participate in both initial replay and concurrent-race payload equivalence, and requires server-side route/product/merchant/canonical-identity validation before stock decrement. Tests are specified; no runtime code/schema changed and no tests were run.

- 2026-10-27 implementation checkpoint: added `migrations/0120_stockout_route_order_evidence.sql` with append-only route-intent and fulfilled-sale evidence tables/guards; extended `placeOrder` with optional `stockoutRouteId`, server-side receiver/product/merchant/canonical-identity checks, route-aware idempotency comparisons, and atomic intent insertion; fulfillment now attempts evidence insertion after the fulfilled transition and its guard requires evidence for route-intent orders. Added migration tests for exact receiver-product intent and immutable/no-delete intent guards. Not yet executed: Bun/SQLite migration tests, typecheck, lint, build, or CI. Transaction-referral beneficiary resolution and reserve reclassification remain unimplemented; payouts remain disabled.

- Verification correction (2026-10-27 08:19 UTC): the current GitHub status API reports `ci/circleci: verify` = `failure` for implementation checkpoint commit `80ab0cbeb498416aad99cf6bb287ee18e2163939` (CircleCI run [#2065](https://circleci.com/gh/ismaileltahawy2/SWENETR/2065)) and for current branch head `951f164d3a6a4061302edb2f5cee4bc1df9cd8dc` (run [#2066](https://circleci.com/gh/ismaileltahawy2/SWENETR/2066)). The prior success statement was incorrect and is superseded by this correction. CircleCI run details require login in the available page fetch, so the exact failing step is not yet verified. Do not mark migration tests, typecheck, lint, build, or the implementation checkpoint as passing until a successful run is observed.


- Verification follow-up (2026-10-27): added a migration regression test for the complete route-intent → fulfilled order → commission allocation → append-only fulfilled-evidence chain. CircleCI `ci/circleci: verify` reported **success** for test commit [`5aacb75ba6010292c1b99ed1ebd7c8ce08104fe7`](https://github.com/ismaileltahawy2/SWENETR/commit/5aacb75ba6010292c1b99ed1ebd7c8ce08104fe7), run [#2068](https://circleci.com/gh/ismaileltahawy2/SWENETR/2068). This is evidence that the CI workflow passed for that exact commit; the subsequent documentation-only commit and current branch head must be checked separately. The failed earlier runs #2065/#2066 remain accurately recorded above. No payout or referral reward writer was activated.

- Branch-head verification follow-up: CircleCI `ci/circleci: verify` reported **success** for documentation checkpoint [`ed5ff1b4396b9cea88d7d6e20a0bfba7061ecb23`](https://github.com/ismaileltahawy2/SWENETR/commit/ed5ff1b4396b9cea88d7d6e20a0bfba7061ecb23), run [#2069](https://circleci.com/gh/ismaileltahawy2/SWENETR/2069). The current branch head at this check was `ed5ff1b4396b9cea88d7d6e20a0bfba7061ecb23`. This confirms the CI workflow passed on that exact head after the evidence regression test and documentation reconciliation; it does not mean referral settlement or payout is complete.


- Test-fixture correction (2026-10-27): a follow-up static audit found the first version of the fulfilled-evidence regression fixture attempted to allocate commission while its order was still `pending`, and its order total did not match the allocation's `gross_minor`. The fixture now transitions `pending → accepted` before allocation and uses matching 10,000-minor-unit order/allocation values. CircleCI `ci/circleci: verify` reported **success** for corrected test commit [`032c9346d18da6e27a7b6c6945306f057a3111cd`](https://github.com/ismaileltahawy2/SWENETR/commit/032c9346d18da6e27a7b6c6945306f057a3111cd), run [#2074](https://circleci.com/gh/ismaileltahawy2/SWENETR/2074). Treat the earlier test-commit pass as superseded for this specific fixture; the corrected fixture's CI pass is the current evidence. This does not validate the unimplemented reserve reclassification or activate payouts.


- Storefront integration checkpoint (2026-10-27): connected the public verified-route-options endpoint to the store loader and order modal; customers can explicitly select an eligible alternative route or leave it as a normal order, and the chosen route ID is included in the idempotent order request. Added source-contract regression tests for route filters, UI payload wiring, and route-aware replay comparisons; added matching selector styling. CircleCI `ci/circleci: verify` reported **success** for code checkpoint [`3c290e690c78bb6383e6a291aa30cb466aece588`](https://github.com/ismaileltahawy2/SWENETR/commit/3c290e690c78bb6383e6a291aa30cb466aece588). This verifies the CI workflow for that code commit, not browser-level behavior or the still-unimplemented referral settlement. No hours were added because elapsed work time is not reliably measured.


- Route-option retention follow-up (2026-10-27): the public route list now keeps earlier notified alternatives visible after the third route hides the original listing; otherwise routes 1–2 could disappear from the customer selector even though they remain valid recorded alternatives. Added a source-contract assertion for this terminal-hide rule. The first follow-up run #2082 reported failure; the subsequent contract-test commit [`8b30894564ae888209452791446cb562ef613119`](https://github.com/ismaileltahawy2/SWENETR/commit/8b30894564ae888209452791446cb562ef613119) and design checkpoint [`b2fa03f0c007c3d0311b4b27a0b0d9e823215cad`](https://github.com/ismaileltahawy2/SWENETR/commit/b2fa03f0c007c3d0311b4b27a0b0d9e823215cad) both report **success** from `ci/circleci: verify`; current head at this check is `b2fa03f0c007c3d0311b4b27a0b0d9e823215cad`. The exact details for #2082 were not accessible without CircleCI login; the later green run is the verified current evidence.


- Route-option query regression (2026-10-27): added a migrated-SQLite test that executes the same route-option query as the public endpoint and asserts route attempts 1, 2, and 3 remain available after attempt 3 hides the origin listing. CircleCI `ci/circleci: verify` reported **success** for test commit [`93216fc41130309ee940eae6f44400238dc8e09b`](https://github.com/ismaileltahawy2/SWENETR/commit/93216fc41130309ee940eae6f44400238dc8e09b). The docs-only head `990b6e4c5120397f70935a8e231ba545cfec4f3f` had a failed run #2085; this later code/test commit passed, and the exact #2085 failure detail was not accessible without CircleCI login. The route UI and public endpoint are now connected at code level; browser end-to-end verification remains open.


- Referral surplus reason schema checkpoint (2026-10-27): added migration `0121_budget_surplus_referral_remainder_reason.sql`, preserving legacy Budget Surplus rows while allowing a dedicated referral minor-unit remainder reason and separate immutable reason rows per allocation/bucket. Recreated currency, reason-bucket, referral/Association cap, safe-integer, immutable-update and no-delete guards; added regression coverage for legacy-row preservation, multiple reasons, duplicate reasons, invalid bucket/reason, shared-pool cap, and immutability. CircleCI `ci/circleci: verify` reported **success** for code/test commit [`2891f5133241d7ad0259fc1978d01078241780e9`](https://github.com/ismaileltahawy2/SWENETR/commit/2891f5133241d7ad0259fc1978d01078241780e9). Remaining critical gate: design and test append-only reserve consumption/reclassification against the existing immutable 40% reserve; no reward writer or payout was enabled.


- Migration DDL correction (2026-10-27): a static SQLite review identified that rebuilding `budget_surplus_entries` also requires temporarily dropping/recreating dependent cap triggers on Association rewards, referral rewards, transaction-referral rewards, and commission reserves. Migration `0121_budget_surplus_referral_remainder_reason.sql` now preserves those trigger definitions around the table swap. The intermediate head had failed CI at run #2104; the corrected implementation commit [`0b7b1010a9a1a712eb0b0c908cff1d654d586548`](https://github.com/ismaileltahawy2/SWENETR/commit/0b7b1010a9a1a712eb0b0c908cff1d654d586548) reports **success** from `ci/circleci: verify`. This confirms the corrected migration/test workflow for that exact commit; the later documentation-only commit must be checked separately.


- Held referral reserve schema checkpoint (2026-10-27): added migration `0122_referral_reserve_reclassification_ledger.sql` with append-only settlement headers and per-destination reserve reclassification facts. Guards bind the settlement to a fulfilled v2 allocation and the full held 40% reserve, enforce exact 20% component caps and safe integers, prevent edits/deletes, and refuse commit until all held reward/Referral Budget Surplus destinations reconcile to the full pool. Regression tests cover over-cap component writes and missing-destination commit rejection. CircleCI `ci/circleci: verify` reports **success** for code/test commit [`21c84310e97a3eeeaf8956ad8ebee180c96fb1ea`](https://github.com/ismaileltahawy2/SWENETR/commit/21c84310e97a3eeeaf8956ad8ebee180c96fb1ea). This is schema groundwork only: shared-pool cap triggers still intentionally reject rewards against the full reserve, no runtime settlement writer is enabled, and no payout is possible.


- Net referral reserve accounting checkpoint (2026-10-27): migration `0123_referral_reserve_net_pool_conservation.sql` adds a net/pending reserve view and updates tree-reward, transaction-reward, and referral Budget Surplus aggregate caps so each consumed amount remains counted as pending until its exact destination row exists, then is counted through that destination. Full-v2-reserve reward/surplus inserts require a matching predeclared reclassification. Added a successful SQLite settlement test for a full 40-unit reserve → 20 tree + 20 transaction held rewards, final commit, unchanged source reserve, and rejection of a post-commit extra reward. CircleCI `ci/circleci: verify` reported **success** for code/test commit [`11b5f028b1d105499d4fca1b90f433188c0ac02a`](https://github.com/ismaileltahawy2/SWENETR/commit/11b5f028b1d105499d4fca1b90f433188c0ac02a). No API settlement writer or payout was enabled; beneficiary resolution from verified route evidence/ancestry is the next gate.


- Settlement planning helper (2026-10-27): added pure helper `src/lib/commerce/referral-settlement-plan.ts` plus `tests/referral-settlement-plan.test.ts`. It calculates deterministic tree shares and equal transaction-referral shares from already-verified inputs, groups unearned amounts by explicit Budget Surplus reason, preserves per-component reclassification detail, and asserts exact 20%/20%/40% conservation. Tests cover eligible and missing beneficiaries, equal-share remainder, reason grouping, invalid participant IDs, unsafe amounts, and component mismatch. CircleCI `ci/circleci: verify` passed for helper/test commit [`2c3b17c63662595974b20d3c63b57b42f952aec2`](https://github.com/ismaileltahawy2/SWENETR/commit/2c3b17c63662595974b20d3c63b57b42f952aec2). This helper does not resolve route/ancestry eligibility or write ledger rows.

- Status correction: the earlier note saying shared-pool triggers still counted the full raw reserve was accurate only at the `0122` schema checkpoint. Migration `0123_referral_reserve_net_pool_conservation.sql` subsequently added net/pending reserve accounting and exact-destination guards, with a successful full reclassification regression. The remaining blocker is the server-side verified-beneficiary resolver and atomic settlement writer; payout remains disabled.


- Policy gate identified (2026-10-27): the order-level route evidence proves one original merchant and one receiving merchant, but the existing `transaction_referral_rewards` schema does not establish which side receives the 20% transaction-referral component. This affects financial rights, so the server-side writer is intentionally paused until the owner confirms whether the beneficiary is the original merchant, the receiving merchant, or a defined equal split among order-evidenced participants. The pure plan helper and append-only/net-reserve database guards are ready for verified inputs, but no production attribution or reward writer is enabled.

- Current-head verification: CircleCI `ci/circleci: verify` reports **success** for policy-gate documentation commit [`1e8b9bf401228bd8d5be277f671c0c69b2ab588a`](https://github.com/ismaileltahawy2/SWENETR/commit/1e8b9bf401228bd8d5be277f671c0c69b2ab588a), run [#2129](https://circleci.com/gh/ismaileltahawy2/SWENETR/2129). The branch is green at this checkpoint; implementation pauses only at the explicit beneficiary-policy decision, with payout still disabled.


- Registration-referral ancestry resolver slice (2026-10-27): added `src/lib/commerce/referral-ancestry-resolver.ts` and `tests/referral-ancestry-resolver.test.ts`. It walks persisted referral-edge facts backward from the fulfilled sale customer's user ID, returns verified ancestors in deterministic root-to-leaf order, excludes the customer from their own beneficiary list, and fails closed on missing ancestry, held/rejected/reversed edges, duplicate parent evidence, malformed chain facts, and cycles. Validation is scoped to the sale's chain so unrelated malformed legacy rows do not block unrelated customers. This is pure resolution only: no D1 query/writer is wired, no reward row is created, and payout remains disabled. Implementation commits: [`ccb7ded`](https://github.com/ismaileltahawy2/SWENETR/commit/ccb7ded047afcc82ca63b45a16fbc9bf5749b3db), [`858582b`](https://github.com/ismaileltahawy2/SWENETR/commit/858582b7c6c46fb9edaeebd7c0b568c545973dc5); tests: [`a462d9d`](https://github.com/ismaileltahawy2/SWENETR/commit/a462d9d0ed33b9c265327114e001dcdd075dc8b7), [`a8ea77c`](https://github.com/ismaileltahawy2/SWENETR/commit/a8ea77cc2340ba86c01bc3516ee4c2196eca9a16). CircleCI status for the newest test commit must be checked before calling this tested.


- Persisted registration-referral ancestry loader slice (2026-10-27): added `src/lib/commerce/referral-ancestry-loader.ts`, which reads `referral_tree_edges` one child at a time, includes held/rejected/reversed statuses instead of skipping them, detects duplicate rows/cycles, rejects the migration's NULL-parent sentinel, and stops after a bounded 64-edge ancestry walk. Added mocked-reader tests in `tests/referral-ancestry-loader.test.ts` for root-to-leaf resolution, unrelated-row isolation, held-edge fail-closed behavior, NULL-parent sentinel, duplicate evidence, and cycles. This is not yet wired into commission settlement and does not write reward/ledger rows or enable payouts. Commits: [`6c26936`](https://github.com/ismaileltahawy2/SWENETR/commit/6c269360018738ba0f00684cfad76e28f08cf6a2), [`0f4e8d8`](https://github.com/ismaileltahawy2/SWENETR/commit/0f4e8d8a3cf731fd768dc95a448788047edd25ef). CI status must be checked before treating these tests as passing.


- Fail-closed read resilience follow-up (2026-10-27): the persisted ancestry loader now converts database read exceptions into an explicit `invalid_ancestry` result instead of allowing a transient read error to bubble up as if attribution were available. Added a mocked database-error regression test. This remains a resolver/reader slice only; it is not connected to commission settlement, creates no rewards, and does not enable payout. Commits: [`e03779e`](https://github.com/ismaileltahawy2/SWENETR/commit/e03779e8315f559fb0e0e72d0250f35d06734df2), [`267be1d`](https://github.com/ismaileltahawy2/SWENETR/commit/267be1d05679e3306620689d9f4bd5d60074d8f9). CircleCI still needs to validate these changes.


- Added a direct regression for the loader's 64-edge maximum (65-edge chain must fail closed after exactly 64 reads), complementing cycle detection. Commit: [`f73b4d5`](https://github.com/ismaileltahawy2/SWENETR/commit/f73b4d580ee11e07d673dc92dc1fd46c6a46ad55). CI status is pending verification for this new test commit.


- Persisted-edge corruption regression (2026-10-27): added a test proving an unexpected status value from a malformed database row is rejected as `invalid_ancestry`, not accepted as a verified registration edge. Commit: [`466efb0`](https://github.com/ismaileltahawy2/SWENETR/commit/466efb005778264680b94c4d3cdee53067484afc). CI status to be checked on this exact commit. No settlement writer or payout was enabled.


- Expanded non-verified ancestry status coverage (2026-10-27): added explicit regression tests for both `rejected` and `reversed` persisted edges, verifying the loader stops at the first non-verified edge and fails closed. Commit: [`1d5de94`](https://github.com/ismaileltahawy2/SWENETR/commit/1d5de948de755470f420e95353c99c1b57b32a9c). CI must be checked for this exact test commit.


- Loader adapter-hardening (2026-10-27): query responses without a `results` array and rows whose `child_user_id` does not match the requested cursor now fail closed as `invalid_ancestry`. Added regression tests for both malformed adapter/database response cases. Source commit: [`ff1b4cf`](https://github.com/ismaileltahawy2/SWENETR/commit/ff1b4cf1b7f6fd734d48d7a5acd858090631f762); test commit: [`db3edef`](https://github.com/ismaileltahawy2/SWENETR/commit/db3edefda409111c1e76a296bf1636be3186e3f3). Check CircleCI for the exact test commit before treating this round as verified.


- CI status correction (2026-10-27): a later combined-status refresh reports test commit `db3edefda409111c1e76a296bf1636be3186e3f3` as **failure**, despite an earlier success response. CircleCI job page fetch returns `login_required`; failure details are unavailable through the current connection, so no root cause is claimed. Architecture checkpoint corrected to avoid treating this test commit as green. The documentation checkpoint commit `b5b168bd3e2040735bacf4530e05da12ec69a045` has CircleCI #2151 pending at the time of this note.


- Malformed ancestry row hardening (2026-10-27): the reader now rejects null/non-object rows, missing identity fields, blank edge IDs/rule versions, and status values outside the persisted enum before building resolver facts. Added regression coverage for null, missing-parent, and blank-ID rows. Commits: source `57566ca3fc36fc78dba22cc3fa02a531c3ebb507`, tests `6a2a7747d52cb47fe2985fc9eec492dd195cfb39`. This is committed but not locally executed; CircleCI is the required verification gate. Existing settlement/payout holds remain unchanged.


- Follow-up CI correction (2026-10-27): latest status refresh reports CircleCI failures for source commit `57566ca3fc36fc78dba22cc3fa02a531c3ebb507` (#2155), regression-test commit `6a2a7747d52cb47fe2985fc9eec492dd195cfb39` (#2156), and report commit `3f3745344c364cd8d6ed9ade48bbacc684ef0737` (#2157). This supersedes earlier success responses. The exact job logs remain inaccessible through the available page fetch (`login_required`), so the root cause is unknown. Do not mark malformed-row hardening verified; keep referral settlement and payouts held.


- Added SQLite migration-contract tests for referral reserve reclassification (2026-10-27): verifies migrations create the settlement/reclassification tables, reserve-balance view, required settlement/reward/surplus guards, and append-only/delete protections. Test commit: `25e6a9f8b11696666275aaf8f8b739899f6dbcef`. It is committed but not locally executed; CI must validate it. This does not enable a settlement writer or payouts.


- Follow-up correction (2026-10-27): the referral reserve migration test was placed on the feature branch in commit `259bbc3d55a288f20e4d5ddc89da53dce06da009`; its migration filename filter uses the correct regex and CircleCI reports **success** for that exact commit. A prior accidental copy on `main` was removed in `9983a7348677b7357afc5b16bbb5b20519e421b3`; that cleanup commit also reports **success**. The test checks migration objects and append-only guards only; it does not execute financial settlement or payouts.


- CI status reconciliation (2026-10-27): although commit `259bbc3d55a288f20e4d5ddc89da53dce06da009` was previously reported successful, a later refresh reports failure #2162 for that isolated commit. Its descendant HEAD `4038460e1987d13c3ebb9779da4f088c319d7f8e` reports CircleCI success. The exact isolated failure remains unknown because CircleCI details return `login_required`; retain the discrepancy rather than asserting a root cause.


- Referral reserve migration test correction (2026-10-27): aligned expected trigger names with migrations 0122/0123, including the actual settlement source guard, commit guard, and transaction-referral guard. CircleCI reports **success** for test commit `6820acaf7b6614b3d5f4a976146ed66368f43829`: https://app.circleci.com/workflow/454bee3d-2e00-4ef1-abbc-deb2a40892d1/job/3d6f0e26-7849-4157-8015-d1c5540517c7. This verifies migration object/trigger presence, not end-to-end settlement execution; payouts remain held.


- Referral ancestry regression expansion (2026-10-27): added cases for blank/padded parent IDs, blank rule versions, and padded edge IDs to the malformed persisted-row suite. CircleCI reports **success** for `fd39f135158141403a94fb8a39b699c27abc8784`: https://app.circleci.com/workflow/5237b5f6-2e74-4182-85c9-7a75e8f7a71e/job/6535e143-bf70-4c61-bc32-d616c25a10f6. The architecture checkpoint now records this evidence and preserves the unresolved historical CI discrepancy.


- CI recheck correction (2026-10-27): CircleCI's combined status for the ancestry-test commit `fd39f135158141403a94fb8a39b699c27abc8784` and reserve-test commit `6820acaf7b6614b3d5f4a976146ed66368f43829` changed from previously observed success to **failure** on a later refresh (#2170 and #2168). The newer report/architecture commits remain pending at the time of this note. This status instability plus inaccessible CircleCI logs prevents confirming the test outcome; do not describe either older commit as currently green until a fresh successful status is confirmed.


- Referral ancestry loader fix (2026-10-27): the malformed-row regression cases included padded edge IDs and padded rule versions, but the loader previously checked only that these values were nonblank. Added strict trim-equality checks for both fields so malformed persisted facts fail closed. CircleCI reports **success** for fix commit `11aa30488bf5bdb44dd4b4b3975b9482d39ad897`: https://app.circleci.com/workflow/3c4f941c-90b9-41b3-a99d-d5e26380101e/job/8a52e673-054d-4c47-9ba0-72621345dbb6. This is the first concrete loader correction in this round with a currently confirmed green check.


- Follow-up regression (2026-10-27): added an explicit padded `rule_version` case to the ancestry loader malformed-row tests. CircleCI reports **success** for `bfa587d1768f8d3d689450032321361666338600`: https://app.circleci.com/workflow/3930ebe9-1226-440f-9f56-f17a88188104/job/2cac511c-14de-4722-b899-1b9d1d3bc1d3. The loader correction and its focused regression coverage are green; reserve settlement end-to-end behavior remains a separate unfinished gate.


- Referral-reserve migration contract test fix (2026-10-27): identified a concrete assertion mismatch: the test queried `trg_commission_referral_settlement_commit_guard` but omitted that same trigger from its expected-name set. Added it to the expected set. CircleCI is **success** for `e75b737a8633cbec960b4fa74efea7f22609f7d1`: https://app.circleci.com/workflow/fd588482-8d55-44be-b112-9f8417e618ca/job/9c1d2512-d74b-4fc8-be3d-a5247b5265bc. This is a verified test-contract correction; it does not by itself establish end-to-end settlement behavior.


- Behavioral settlement-gate regression (2026-10-27): added a migrated-SQLite integration test that creates a valid fulfilled v2 order, allocation and held referral reserve, then verifies an incomplete settlement cannot transition from `preparing` to `committed`. The test asserts the transaction remains preparing after rejection and checks the reserve-balance view. CircleCI reports **success** for `595c109ee7e8bd052e64db97d8354991f6975b8d`: https://app.circleci.com/workflow/d3815daf-6aba-42a4-b9ba-014d613b766a/job/0ce218cb-824e-4b52-9603-adfcda3cf661. This tests the commit gate's incomplete-settlement rejection; it does not enable any payout.


- Positive end-to-end conservation regression (2026-10-27): added a migrated-SQLite test that reclassifies both v2 referral components (2 + 2 minor units) to one valid `no_referral_attribution` Budget Surplus destination, commits the settlement, and asserts the reserve view reports gross=4, consumed=4, pending=0. CircleCI reports **success** for `4db66d5062715e93cee1197a2d8b17cbf9c127b2`: https://app.circleci.com/workflow/a45eeda5-36d5-4ced-b661-7361ff020e92/job/7d4397ef-11c4-405c-a956-bba4c876fa05. This proves one complete no-attribution settlement path under SQLite migration tests; it does not enable payout or settle referred-beneficiary attribution.


- CI status reconciliation (2026-10-27): a later refresh changed the previously successful status for `4db66d5062715e93cee1197a2d8b17cbf9c127b2` to **failure** (#2187). Its failure details are not available in the current linked status result, so no root cause is claimed. A follow-up commit `83843204d637ffa2d11cdcddeb4171477dcd63c0` adds assertions that committed settlement headers and reclassification rows cannot be updated/deleted; its current CircleCI status is **success**: https://app.circleci.com/workflow/72753956-7b46-4e66-9647-ecd06cd4f2fe/job/6ec869b3-3312-426f-b7fa-bafb3433c5fd. Continue treating the green result as evidence for the latest commit only, not as proof that every historical workflow is stable.


- Settlement retry/idempotency regression (2026-10-27): extended the successful no-attribution integration test to attempt a duplicate settlement using the same allocation/reserve/idempotency key and assert the duplicate is rejected with exactly one settlement row remaining. CircleCI reports **success** for `c345a215ebac6c0992a67b90d69e5d52ea9e0640`: https://app.circleci.com/workflow/2737043b-6d42-4afa-834f-ff5a28162c61/job/67a00972-4403-4e04-9e6a-898d07577a6c. The same test asserts committed settlement and reclassification facts cannot be updated/deleted.


- Mixed-destination referral settlement regression (2026-10-27): added a migrated-SQLite integration case splitting the 4-minor-unit referral reserve between a held tree reward (2) and an unearned-attribution Budget Surplus entry (2). The test commits the settlement and asserts reserve totals gross=4, consumed=4, pending=0 while the reward remains held (not payable). CircleCI reports **success** for `7527111dda7954e42d85e4b89ab66bdaac25e281`: https://app.circleci.com/workflow/14e66e2a-c4d1-4778-aa1c-5faffd70d0db/job/e5d0d3b4-80cf-4aeb-8e7b-de626a7ccc08. This covers one mixed tree-reward/surplus path; transaction-referral beneficiary attribution and payout remain disabled.


- Dual-reward destination settlement regression (2026-10-27): added a SQLite migration test that reclassifies the full 4-minor-unit reserve into a held tree reward (2) and a held transaction-referral reward (2), commits, and verifies gross=4, consumed=4, pending=0. Both reward rows remain `held`; payout statuses are not enabled. CircleCI reports **success** for `176fdfc3d2407b1747c01cc23abdabeaa6574687`: https://app.circleci.com/workflow/5dab0ec1-e336-46fc-bb61-e8b064072a1e/job/668c4cd7-10b2-46e4-88ab-f403b1071d44.

## 2026-10-27 — Equal transaction-referral allocation decision recorded

- **Branch:** `fix/commission-reserve-terminal-states`
- **Architecture decision commit:** [`7cb8b8c51c840ecd09375ebd5c9ecea43b9ebe7e`](https://github.com/ismaileltahawy2/SWENETR/commit/7cb8b8c51c840ecd09375ebd5c9ecea43b9ebe7e)
- **Owner decision:** the 20% transaction/sale-referral pool is split equally among all eligible merchants regardless of count. Per-merchant share is the eligible pool divided by eligible merchant count. Eligibility remains governed by approved exact-product and confirmed-sale rules; original/rerouted status alone gives no preference. If there are no eligible recipients, the amount follows the existing no-attribution Budget Surplus rule.
- **Policy status:** recorded in `docs/ARCHITECTURE-EXECUTION-ORDER.md`; no further owner decision is needed for equal splitting.
- **CI status at report time:** the documentation commit is **pending** in CircleCI [#2202](https://circleci.com/gh/ismaileltahawy2/SWENETR/2202). The mixed reward/surplus test commit `7527111dda7954e42d85e4b89ab66bdaac25e281` currently reports **failure** in CircleCI [#2196](https://circleci.com/gh/ismaileltahawy2/SWENETR/2196), so it must not be represented as currently green despite its earlier successful observation.
- **Next dependency-ready work:** investigate the exact current CircleCI failure, then add rollback/atomicity and retry-after-rollback coverage for reserve reclassification. Keep all reward rows held; no runtime settlement writer or payouts.
- **Project completion:** **Baseline pending audit**. This documentation decision does not establish implementation completion.
- **Hours:** no measured elapsed-hours figure is available; do not add an invented increment to the historical 312-hour baseline.

- **Settlement rollback atomicity regression (2026-10-27):** added a test that deliberately causes a later transaction-referral destination insert to fail after the tree-reward destination was inserted within the same explicit transaction. It verifies all destination/reclassification rows roll back, settlement remains `preparing`, and reserve remains fully pending (gross=4, consumed=0, pending=4). CircleCI **success** for commit [`3c79efedf028d741db5d1b83984b0f3c09c0fa10`](https://github.com/ismaileltahawy2/SWENETR/commit/3c79efedf028d741db5d1b83984b0f3c09c0fa10): https://app.circleci.com/workflow/59d711d4-9e4f-45e2-8d9e-fd5b8d43585b/job/6d556231-b606-46b5-8635-bff4f4c7c6c1.
- **Latest architecture/report status check:** architecture decision commit `7cb8b8c51c840ecd09375ebd5c9ecea43b9ebe7e` now reports **failure** in CircleCI (#2203); the subsequent rollback-test commit is green. Re-run the docs-only commit after updates and keep statuses tied to exact SHAs.
- **Next test:** successful retry after a rolled-back attempt, then expand invalid destination/currency/component cases. Runtime settlement writer and payouts remain disabled.

- **Invalid reserve destination/currency regression (2026-10-27):** commit [d17b63b55207545666cb41d5d9a600a5aa91a924](https://github.com/ismaileltahawy2/SWENETR/commit/d17b63b55207545666cb41d5d9a600a5aa91a924) adds assertions that mismatched component/destination pairs and currency drift are rejected without leaving reclassification rows. CircleCI #2209 now reports **failure**: https://circleci.com/gh/ismaileltahawy2/SWENETR/2209. Exact failing log output remains unavailable, so the test is not accepted as passing and its cause is not guessed.
- **Status correction:** refreshed combined-status checks show the retry test commit `90186c89eb78d74aba5b934c12f503ede688b7a0` and prior rollback-only commit `3c79efedf028d741db5d1b83984b0f3c09c0fa10` as **failure** now (CircleCI #2207 and #2204 respectively), despite earlier green observations. Their exact failing log output has not been retrieved, so do not infer a cause or claim the regressions passed.
- Latest code commit `d17b63b55207545666cb41d5d9a600a5aa91a924` and the following architecture-doc commit require fresh CI status checks. Keep runtime settlement writer and payouts disabled until failures are understood and verified green.
- **Retry-after-rollback regression (2026-10-27):** extended the atomicity test to retry the same settlement after the injected foreign-key failure. The retry uses the same rolled-back identifiers, commits both destination rows inside one transaction, and asserts the reserve transitions once from gross=4/consumed=0/pending=4 to gross=4/consumed=4/pending=0; both rewards remain `held`. Commit [`90186c89eb78d74aba5b934c12f503ede688b7a0`](https://github.com/ismaileltahawy2/SWENETR/commit/90186c89eb78d74aba5b934c12f503ede688b7a0) is **pending** in CircleCI at [#2207](https://circleci.com/gh/ismaileltahawy2/SWENETR/2207); do not call it passed until the result turns green.
- The rollback-only regression commit `3c79efedf028d741db5d1b83984b0f3c09c0fa10` is green, and architecture/report documentation commits `7eca774e37d942dd86ab16fd2ccf0fccf7bcb756` and `43843f9d36a62b17fd79beef6a99bd795b1c3c2e` both report CircleCI success. This confirms the owner decision and rollback evidence are documented, while retry behavior awaits CI verification.

- **Current blocking gate (2026-10-27, latest refresh):** CircleCI #2209 reports failure for invalid destination/currency regression `d17b63b55207545666cb41d5d9a600a5aa91a924`; CircleCI #2212 reports failure for report commit `35ca72f7bed7281d73bd29f314f65d7c428edc2d`. The latest architecture gate commit is `3274b9db422e45ee799d44ec1d7897f6057da641`; its status had not yet returned a CircleCI context at this check.
- The user supplied CircleCI #2209 job details: UI contract, adaptation contract, lint, and typecheck passed; the job failed in `Automated tests (CircleCI Smarter Testing)` while running `circleci testsuite run "ci tests"`. The pasted job output does not identify the failing test/assertion. CircleCI run details for #2212 remain pending/ not accessible through current read tools. Do not infer a cause. The newer failure statuses supersede any earlier green observations for the same code history. Do not infer a cause or continue adding settlement logic blindly.
- **Next ordered action:** obtain the exact verify log (from the CircleCI job output), fix only the proven cause, then rerun the focused SQLite ledger test and full verification. Runtime settlement writer and payouts remain disabled. No merge to `main` or public deployment.


### 2026-10-27 — Association trigger / migration bootstrap repair

- **Branch:** `fix/commission-reserve-terminal-states`
- **Failure evidence:** CircleCI Pipeline #2225 reported `SQLiteError: error in trigger trg_association_reward_pool_cap_update: no such table: main.budget_surplus_entries` while shared test setup applied numbered migrations to a fresh in-memory database.
- **Root cause:** migration `0121_budget_surplus_referral_remainder_reason.sql` rebuilt `budget_surplus_entries` without first dropping the external update trigger that queried that table. The trigger was left invalid during the table swap.
- **Source fix:** commit `ff35ff56e57a7ba8003c24369a9221b77cca7f46` now drops the association reward update-cap trigger before rebuilding the table and recreates it afterward, preserving the cap across association rewards, association reserves, and Budget Surplus.
- **Verification status refresh:** the original source-fix commit's CircleCI run (#2220) later reported **failure**. A subsequent commit, `4393897833903c744ae3dc9dd17335fb68601652`, includes the same source fix with documentation-only changes and its `ci/circleci: verify` run reports **success**: https://app.circleci.com/workflow/41f753eb-8a55-453a-a64c-adb0d23e0bc1/job/a1739aec-393c-4974-8845-5f63f69a582b. No source code changed between those commits, so the green descendant run verifies the migration fix. The latest daily-report-only commit is pending its own CI run.
- **Follow-up:** documentation-only commit `cb9c033fd716559bc2e0486b155a681cffe4084c` is still pending its own CircleCI run at https://circleci.com/gh/ismaileltahawy2/SWENETR/2221. Runtime settlement writer, payout, merge to main, and public release remain disabled.


### 2026-10-27 — Latest verification and next ordered audit

- **Latest checked CI:** CircleCI `ci/circleci: verify` for commit `764f2783fb980c5c10487dd5fd44bc59c31fa1ea` reports **success**: https://app.circleci.com/workflow/088171cb-99cb-4d48-ba8f-271f9f87622c/job/171b485d-7861-45fd-9f0d-eee5ecc81a42.
- The successful verify run validates the configured automated tests and local-only D1 migration smoke checks for that commit, including the association trigger/table rebuild repair. It does not prove production D1 concurrency or authorize financial settlement/payout.
- Migration prefixes 0116–0119 are duplicated across four filename pairs. Current evidence does not show a migration runner failure: test bootstrap sorts full names, and the D1 harness uses Wrangler's migration ledger with a second-apply no-op check. Do not rename already-applied migration files without a compatibility plan.
- **Next ordered task:** audit the order/inventory state machine against actual server-function transaction boundaries, then identify any missing D1-compatible concurrency regression. Existing SQLite coverage includes final-stock competition, idempotent placement retries, cancellation stock restoration/overflow, fulfillment idempotency, rollback, and missing audit-event failures. SQLite tests alone do not certify production D1 concurrency.
- Project and workstream completion percentages remain **Baseline pending audit**; tracked hours remain unavailable. Do not invent percentages or add estimated hours to the historical 312-hour baseline.
- Runtime settlement writer, payouts, merge to main, and public release remain disabled.


- **Order-placement stale snapshot regression (2026-10-27):** added a regression in `tests/order-placement-stock-claim.test.ts` for stale owner, currency, and canonical-product identity between the pre-read and conditional stock claim. Each case asserts stock is unchanged and no order/creation event is recorded. CircleCI reports **success** for commit [`98373306ad97423005f23b31824f9298746b0d0f`](https://github.com/ismaileltahawy2/SWENETR/commit/98373306ad97423005f23b31824f9298746b0d0f): https://app.circleci.com/workflow/50a75a0d-48d9-44de-8f8c-b90b16fdb61b/job/070a176f-5fd5-4aee-92d7-300fe65de2d0. No local test run was performed; evidence is the CircleCI run.
- **Next ordered review:** server-function idempotency and fulfillment/cancellation race handling; real D1 concurrency remains unverified. Runtime settlement writer and payouts remain disabled.


- **Order idempotency identity consolidation (2026-10-27):** introduced `src/lib/commerce/order-placement-idempotency.ts` and reused it in both prior-order replay and concurrent-retry reconciliation, then added tests for exact replay and mismatches across all immutable request identity fields. CircleCI reports **success** for commit [`29568bc08d03f065eec004f2a916b6fe848fae27`](https://github.com/ismaileltahawy2/SWENETR/commit/29568bc08d03f065eec004f2a916b6fe848fae27): https://app.circleci.com/workflow/19cc05aa-5c0e-41fa-bb12-386867d5a496/job/bbb6b558-3931-41c4-ad64-8eaa78f2d8d7. No local test run was performed.
- **Next ordered gate:** D1-specific transaction/concurrency review. SQLite tests and configured CI do not establish live D1 concurrency behavior; no production DB operation or payout was performed.


- **Association eligibility correction (2026-10-27):** enforced the policy requirement of at least three completed sales for the exact verified canonical product before a receiving merchant qualifies for Association rewards. Added migration `0122_association_requires_three_fulfilled_sales.sql`, updated candidate selection plus both minor-unit and TAHAWY write guards, and added regression coverage rejecting a recipient with only two qualifying sales. Qualified fixtures now seed three completed sales. CircleCI reports **success** for commit [`59873d0a70256d9dbf90b4b87043960f7bb061c9`](https://github.com/ismaileltahawy2/SWENETR/commit/59873d0a70256d9dbf90b4b87043960f7bb061c9): https://app.circleci.com/workflow/41a76c97-f616-44f3-a80f-5b5c81398b9a/job/3a49b898-8e31-4a54-988a-51f51e0e069c. No local tests were run; evidence is CircleCI.
- **Next ordered review:** exact-product sales counting and legacy orders without canonical identity snapshots. Such legacy orders are excluded from eligibility by the current guard. Live D1 concurrency remains unverified; payouts, settlement writers, merge to main, and public release remain disabled.


- **Stockout route evidence guard (2026-10-27):** the database now independently verifies at least three real fulfilled orders by the origin merchant for the same canonical product identity; a caller-provided count cannot manufacture eligibility. Updated both stockout route creation and candidate-listing sales queries and added a regression for fabricated sales evidence. Migration: `0123_stockout_route_requires_real_sales.sql`. CircleCI reports **success** for commit [`f2a1d890d446e152cd95996575eb2f7b932f67d2`](https://github.com/ismaileltahawy2/SWENETR/commit/f2a1d890d446e152cd95996575eb2f7b932f67d2): https://app.circleci.com/workflow/0633722d-3157-4764-bda4-f1b6b6c2b3f8/job/ace18660-b832-41f4-af34-8c9da7c87130.
- **Association eligibility guard (same work session):** migration `0122_association_requires_three_fulfilled_sales.sql` enforces three fulfilled exact-canonical-product sales for both Association reward ledgers; candidate selection and write-boundary checks match the same rule. CircleCI verified the source and fixture changes in commit [`59873d0a70256d9dbf90b4b87043960f7bb061c9`](https://github.com/ismaileltahawy2/SWENETR/commit/59873d0a70256d9dbf90b4b87043960f7bb061c9).
- These are configured CI results only. No local tests or live D1 operations were performed. The next audit item is a safe plan for duplicated historical migration prefixes 0116–0119 and continued D1-specific transaction/concurrency review. Settlement writers, payouts, merge to main, and public release remain disabled.

## Migration-prefix audit update — 2026-10-27

- **Change:** commit `e7249d4db9d68829d6722f4beedbca217ec5458f` updates `tests/schema.test.ts`: instead of incorrectly requiring every legacy numeric prefix to be unique, it verifies unique full migration filenames, deterministic lexical application order, and explicitly records the four existing duplicate-prefix pairs (0116–0119).
- **Why this is safer:** renaming a migration that may already be recorded in Wrangler's D1 migration ledger can cause it to appear as a new migration. No existing migration files were renamed or reordered.
- **Documentation:** architecture-plan commit `9cd7ba10917e0bbf76d1cfe7d3424270208053f2` records the decision and keeps the D1 verification gate open.
- **Verification limitation:** this is a remote repository edit; no local Bun/SQLite or Wrangler command was executed in this turn. CI must prove the schema suite and full validation. The local-only harness `bun run test:d1:local` must also be checked in an actual CI run before claiming D1 migration-ledger behavior verified.
- **Status:** CODED; test/CI pending. No project completion percentage is inferred from this single change. No deployment, merge, settlement, or payout is authorized.

## D1 guard smoke coverage — 2026-10-27

- **Change:** commit `56602c31b6a2292aeb572e6a751117f87e20a16e` extends `scripts/test-d1-local.sh` to require the stockout route eligibility, merchant-owner, and two-party notification triggers, as well as the Association reward insert eligibility trigger.
- **Rationale:** a migration can exist in the repository while the dedicated D1 smoke harness fails to detect a missing trigger in the migrated schema. This makes the test-only harness assert the protections that were recently strengthened.
- **Evidence status:** coded; CircleCI `verify` for the script commit was pending at the last check. Documentation commit `218c6ac2b8d8d00ca8aa75b937ecf476f56eac5f` records the architecture rationale. Do not mark D1 verification complete until the pipeline's `test:d1:local` step passes.
- **Safety:** local-only D1 harness remains unchanged; no remote DB, deployment, merge, settlement, or payout action was taken.

## Order idempotency adaptation-contract alignment — 2026-10-27

- **Finding:** the adaptation checker still expected request identity comparisons to be written inline in `placeOrder` (for example, `prior.customer_name === data.customerName` and `concurrent.customer_user_id === customerUserId`). The implementation had already consolidated those checks into `src/lib/commerce/order-placement-idempotency.ts`, which is covered by `tests/order-placement-idempotency.test.ts`. This made the static contract incompatible with the shared-helper design and could report a false failure despite the intended identity checks being centralized.
- **Change:** commit `ae4c062ff73a90e78f3e5cc72c45396711880350` updates `scripts/check-adaptation.mjs` to verify that both prior-order and concurrent-retry paths call `matchesOrderPlacementRequest`, and that the shared helper checks product, name, phone, address, quantity, referral code, authenticated customer identity, and stockout route identity. It retains the unique durable `orders.idempotency_key` migration checks and exact order-ID + creation-event reconciliation checks.
- **Verification:** CircleCI `verify` was **pending** at the last status query: https://app.circleci.com/workflow/fcbfc0bc-5b22-4a38-9876-07636d5005a0/job/35fa19b3-a7f3-435c-801f-4f3fddffdddb. This is not yet a confirmed fix. No local Bun tests or live D1 concurrency tests were run.
- **Safety:** no new retry-key table was added because the existing unique persisted `orders.idempotency_key` plus order/event reconciliation already form the durable record path; adding a second registry without evidence could introduce consistency problems. No merge, deployment, public release, settlement, or payout was performed.


## 2026-10-28 — verified branch checkpoint

- Active branch: fix/commission-reserve-terminal-states
- Tested code commit: [4c344d4c53f19af10d5165d56d2b372279352840](https://github.com/ismaileltahawy2/SWENETR/commit/4c344d4c53f19af10d5165d56d2b372279352840)
- CircleCI: ci/circleci: verify = SUCCESS ([exact job](https://app.circleci.com/workflow/dfa13273-a918-49e8-af0c-26db7d96ffc2/job/df5bc78d-f530-4648-a6ca-0f6af74edeac)). This confirms the configured checks for that commit only; no production or populated remote D1 verification is implied.
- Overall completion: BASELINE PENDING AUDIT. The deliverable inventory and evidence denominator are not yet fully reconciled, so a whole-project percentage would be speculative.
- Workstream status: Association eligibility/ledger regression — TESTED for this commit; migration chain, Worker/D1 concurrency and broader release gates — still open. No production deploy, merge, or money movement performed.
- Verified work: corrected Association guard precedence and aligned fixtures so tests that target pool caps, immutable facts, and TAHAWY aggregation have valid exact-product eligibility data.
- Next dependency-ready task: continue Phase 2 schema/migration integrity review, then validate order/inventory state behavior against the local Worker/D1 harness as the execution plan requires.
- Tracked hours: no unmeasured session duration added. The last recorded cumulative basis remains 312 hours until a measured addition is available.


## 2026-10-28 — migration inventory follow-up

- Recursive migration inventory confirmed **128 SQL migration files** and six duplicate numeric prefixes: 0116, 0117, 0118, 0119, 0122, and 0123. The two latest pairs were missing from the prior inventory note; this has now been corrected in the architecture plan and schema test. Full filenames remain unique and tests apply migrations in deterministic lexical order; do not rename files that may already exist in a D1 migration ledger.
- Schema inventory test commit: [f1bd8231ec4749241b3d3ad22e30630559b17b82](https://github.com/ismaileltahawy2/SWENETR/commit/f1bd8231ec4749241b3d3ad22e30630559b17b82). CircleCI verify: **SUCCESS** ([exact job](https://app.circleci.com/workflow/ee78efc7-9d98-4cf0-8d16-3724a02d296d/job/a8833dcb-7ea4-48d4-b951-d581fbbd900a)). This verifies the updated inventory assertion and configured CI checks for that commit; migration renaming/history cleanup remains deferred pending ledger-aware review.
- Overall completion remains **Baseline pending audit**. The next task is a dependency-aware review of the two 0122 and two 0123 migrations plus the existing local D1 smoke harness, without touching remote/production databases.


## 2026-10-28 — open PR dependency inventory

- GitHub API snapshot: **26 open PRs, all draft**. The initial base/head relationship inventory is recorded in docs/EXECUTION-REGISTER.md; full diff overlap, mergeability, check status and branch freshness still require review.
- The highest-risk overlapping cluster is #15/#18/#21/#24/#25/#26/#30/#35. Do not merge parallel order/ledger work without reconciling migrations and current business policy. PR #13's historical 50/40/10 wording and PRs #29/#30's automatic price-uplift model are not compatible with the current approved 50/20/20/10 split and merchant-listed-price rule as written.
- No PR was merged, closed, rebased, or deleted. Phase 0 inventory is partially complete; overall project completion remains **Baseline pending audit**.


## 2026-10-28 — high-risk PR overlap audit

- Compared changed-file inventories for PRs #15, #18, #21, #24, #25, #26, #30, and #35. Counts: 65, 11, 61, 3, 2, 1, 15, and 59 changed files. Multiple core paths overlap, including commerce.functions.ts, commerce-security.test.ts, schema.test.ts, CircleCI/adaptation checks, and migrations 0002/0006/0007. Detailed findings are recorded in docs/EXECUTION-REGISTER.md.
- Integration remains blocked pending patch-level and migration dependency review. No PR state changed and no PR's CI status was treated as transferable to the active branch.
- Current completion report remains Baseline pending audit; Phase 0 PR inventory is partially complete, not closed.


## Branch-head qualification — 2026-10-28

- Current branch head after documentation-only audit commits: [0909f30296aab24220cf99ff24b06115f7b911f9](https://github.com/ismaileltahawy2/SWENETR/commit/0909f30296aab24220cf99ff24b06115f7b911f9).
- Latest code/test commit with a verified green CircleCI status remains [f1bd8231ec4749241b3d3ad22e30630559b17b82](https://github.com/ismaileltahawy2/SWENETR/commit/f1bd8231ec4749241b3d3ad22e30630559b17b82). The commits after it update documentation only; no claim is made that CircleCI ran on the latest documentation head.


## 2026-10-28 — focused PR review

- Reviewed PRs #24/#25/#26 against active source and tests. No cherry-pick needed for #25's stale product snapshot guard: active `placeOrder` already validates active/non-deleted product, stock, unchanged owner/listed price/currency/canonical identity, and reconciles the exact creation event plus concurrent idempotency-key winner.
- PR #26's cancellation behavior is already represented in active SQLite/security tests, including one-time stock restoration, rollback on missing stock/event effects, and wrong-merchant rejection. PR #24 proposes an ownership-history guard already present as `migrations/0013_product_owner_immutable_after_orders.sql`; do not add its `0005` migration as a duplicate.
- This was a source/test comparison, not a new test execution. Latest code commit with a verified green CircleCI status remains `f1bd8231ec4749241b3d3ad22e30630559b17b82`; branch head has subsequent documentation-only commits. PRs remain unchanged and unmerged.


## 2026-10-28 — stockout notification guard regression checkpoint

- Active branch: `fix/commission-reserve-terminal-states`.
- Latest focused test commit: [cfdbd75aed5e2b3e8879a4b8cca5f10017eed6f0](https://github.com/ismaileltahawy2/SWENETR/commit/cfdbd75aed5e2b3e8879a4b8cca5f10017eed6f0). CircleCI verify: **SUCCESS** ([exact job](https://app.circleci.com/workflow/40508a51-bb99-4cd1-b143-edb1d616fc3d/job/9395af53-603a-42b9-b155-69128da8a506)).
- Added a SQLite migration regression test proving that a route with only the origin merchant's durable notification cannot transition to `restock_notified`; it must remain `created`. The preceding green test commit also checks that a later reroute cannot reuse the preceding route's notifications and that wrong-recipient notifications do not satisfy the recipient pair.
- Evidence scope: migration/SQLite regression tests and configured CI checks for the exact commit. This does **not** prove authenticated Worker/D1 end-to-end behavior, production readiness, or payout readiness.
- Next dependency-ready task: review route notification identity/immutability and API replay/transaction behavior, then inspect the local Worker/D1 test harness before claiming integration coverage.
- Overall completion: **Baseline pending audit**; no hours added because no independently measured duration is available. No merge or deployment performed.


## 2026-10-28 — notification audit identity checkpoint

- Latest focused code/test commit: [cb1baa90b6cd89e3debdea0ccc486c52b09d3d8e](https://github.com/ismaileltahawy2/SWENETR/commit/cb1baa90b6cd89e3debdea0ccc486c52b09d3d8e), testing that a durable stockout notification cannot be reassigned from route 1 to route 2 after creation.
- CircleCI combined status for this exact commit: **SUCCESS** ([exact job](https://app.circleci.com/workflow/ee426c40-a40e-41cd-97f5-469d8cfea3c7/job/34064900-3417-469d-8921-9399954f87ca)). This supersedes the earlier pending observation. Evidence applies to this commit and configured checks only.
- Notification regression coverage now includes wrong recipient pair, partial recipient pair, cross-reroute notification reuse, and immutable route linkage. Authenticated Worker/D1 end-to-end replay and concurrency coverage is still not established by these SQLite migration tests.
- Next dependency-ready task: inspect notification identity guard coverage and the local Worker/D1 harness, then run the configured commands locally if the owner’s computer is available. No public deployment, merge, or remote database operation performed.
- Overall completion remains **Baseline pending audit**. No hours added without an independently measured duration.


## 2026-10-28 — mismatched stockout idempotency replay regression

- Added a negative-path assertion to `scripts/test-http-rpc-security.mjs`: after a successful stockout route creation and same-payload replay, reusing the same idempotency key with a different origin product must fail safely.
- The test then re-queries disposable local D1 and requires the original route/notification counts to remain exactly one route and two recipient notifications. This checks payload binding and no-mutation behavior, not just successful same-payload replay.
- Test commit: [749ce51e18d13d43c8f7e3d077a56687c6cec40c](https://github.com/ismaileltahawy2/SWENETR/commit/749ce51e18d13d43c8f7e3d077a56687c6cec40c).
- **Validation pending:** the test was edited through the repository connector; the local build, `bun run build:cloudflare`, and `bun run check:http-rpc-security` were not executable in this session. No pass is claimed until CI or local output confirms it.
- Scope remains test-only. No production/remote database, deployment, merge, or business policy was changed.
- Overall completion remains **Baseline pending audit**; no hours added because no independently measured duration is available.


## 2026-10-28 — bind stockout replay to both products

- Extended the local Worker/D1 RPC security test to cover both mismatched-origin and mismatched-receiver replays using an already-consumed idempotency key.
- Each negative case asserts that the original durable route and its two recipient notifications remain unchanged. The existing successful same-payload replay case remains intact.
- Test commit: [bbb875b8cba256bde1e68cf8ad7d0b3165b6f590](https://github.com/ismaileltahawy2/SWENETR/commit/bbb875b8cba256bde1e68cf8ad7d0b3165b6f590).
- Validation status must be read from this commit's CI; no local runtime result is claimed.
- Scope remains test-only. No production database, deployment, merge, or finance policy was changed.
- Overall completion remains **Baseline pending audit**; no unmeasured hours added.

## 2026-10-28 — routed stockout checkout intent and retry

- Extended the disposable local Worker/D1 HTTP RPC security harness beyond invalid-route rejection: after creating a valid route, the test recovers its persisted route ID and submits checkout for the exact receiving product.
- The test asserts a pending order with a creation event and a matching `stockout_route_order_intents` record tied to the original and receiving products. It also asserts inventory decreases once (5 to 4) and remains at 4 after retry with the same idempotency key, with exactly one order and one route intent.
- Test commit: [0b49f3fdbb5d71dc2d3a315e1c3ab197893eaa42](https://github.com/ismaileltahawy2/SWENETR/commit/0b49f3fdbb5d71dc2d3a315e1c3ab197893eaa42).
- CI/runtime validation is pending until the commit's configured checks finish. No local run is claimed.
- This adds routed checkout + retry coverage only. Merchant fulfillment of the routed order, immutable fulfilled-route evidence, commission allocation, and allocation replay/rollback remain open.

## 2026-10-28 — routed order fulfillment and commission evidence

- Extended the local Worker/D1 RPC harness to move the routed receiving-merchant order through `accepted` and `fulfilled` using the real authenticated merchant workflow.
- The test requires one fulfilled order, one unique commission allocation, and one `stockout_route_fulfilled_evidence` row joined to the original route intent and exact receiving product/merchant/canonical identity.
- A repeated fulfillment attempt must be safely rejected and leave exactly one allocation, one fulfilled-route evidence row, and four commission component accruals.
- Test commit: [1538afaccd713937756c6a213e5cdfc47886735a](https://github.com/ismaileltahawy2/SWENETR/commit/1538afaccd713937756c6a213e5cdfc47886735a).
- CI/runtime validation is pending until this commit's configured checks finish. No local runtime execution is claimed.
- Scope remains test-only. Verify any CI failure before changing production logic; allocation rollback and detailed commission-component policy assertions remain separate follow-up work.

## 2026-10-28 — assert the routed sale commission policy

- Added a persisted-D1 assertion for the routed order's commission basis and allocation components: a 1,000-minor-unit EGP gross sale must produce a 10-minor-unit 1% commission split into project 5, referral-tree 2, transaction-referral 2, and association pool 1 under the existing 50/20/20/10 policy.
- Test commit: [cc7130662de2be5e821f9c134b3f47c947f5bac4](https://github.com/ismaileltahawy2/SWENETR/commit/cc7130662de2be5e821f9c134b3f47c947f5bac4).
- CI/runtime validation remains pending until this commit's configured checks finish; no local runtime execution is claimed.
- This adds a regression assertion only; it does not change financial policy or allocation implementation.

## 2026-10-28 — strengthen fulfillment rollback invariants

- Expanded the existing injected `commission_component_accruals` failure test to assert rollback across nine persisted outcomes: order remains accepted; no commission allocation, component accrual, order event, commission reserve, Association pool reward, Association TAHAWY reward, or fulfilled-route evidence survives; and product stock remains unchanged.
- Test commit: [eb747f0ed6585b247134ab22abd994a723606747](https://github.com/ismaileltahawy2/SWENETR/commit/eb747f0ed6585b247134ab22abd994a723606747).
- The change strengthens assertions only; configured CI is pending and no local runtime result is claimed.

## 2026-10-28 — verify ledger consistency in terminal-state races

- Strengthened the concurrent cancellation-versus-fulfillment Worker RPC assertion: a cancellation winner must leave stock unchanged and zero allocation/component/reserve rows; a fulfillment winner must leave exactly one allocation and four commission component accruals alongside the single terminal event and one-unit stock decrement.
- Test commit: [03ea1ab889fdcf0ec4bcba3f7c0f268f8f645c39](https://github.com/ismaileltahawy2/SWENETR/commit/03ea1ab889fdcf0ec4bcba3f7c0f268f8f645c39).
- This is test-only coverage. CI result is pending at commit time; no local runtime execution is claimed.

## 2026-10-28 — cover concurrent duplicate fulfillment retries

- Added a dedicated Worker RPC fixture and simultaneous duplicate-fulfillment requests. The assertion requires exactly one successful terminal transition, one order event, one stock decrement, one commission allocation, and four commission component accruals.
- Test commit: [af2627aabd00a67c908e92efa6934a0fc89e0198](https://github.com/ismaileltahawy2/SWENETR/commit/af2627aabd00a67c908e92efa6934a0fc89e0198).
- Test-only coverage; CI is pending and no local runtime execution is claimed.

## 2026-10-28 — assert commission split during concurrent fulfillment

- Tightened the simultaneous duplicate-fulfillment test to inspect persisted allocation values as well as row counts. For the 1,000-minor-unit EGP fixture it now requires commission 10 and the unchanged 5/2/2/1 project/referral-tree/transaction-referral/Association split, in addition to one terminal event, one stock decrement, one allocation, and four component accruals.
- Test commit: [d4b086797e5d213e1b7fdf4c2ba260204ac89a7f](https://github.com/ismaileltahawy2/SWENETR/commit/d4b086797e5d213e1b7fdf4c2ba260204ac89a7f).
- Test-only change; CI status pending and no local runtime execution claimed.

## 2026-10-28 — assert referral reserve uniqueness under concurrency

- Extended the concurrent duplicate-fulfillment database assertion to verify referral reserve state too: exactly one referral reserve row totaling 4 minor EGP units for the fixture's 4-unit combined referral share, alongside the exact 10-unit commission split and one-time inventory/event/allocation/component writes.
- Test commit: [10b4be25a956ce0df07976d5604e9afc56268da5](https://github.com/ismaileltahawy2/SWENETR/commit/10b4be25a956ce0df07976d5604e9afc56268da5).
- Test-only assertion change. CI is pending; no local runtime execution is claimed.


## 2026-10-28 — verify referral reserve review reason under concurrency

- Strengthened the concurrent fulfillment database assertion again: in addition to one reserve row and the exact amount, it now requires the referral reserve reason to remain `held_for_review`, matching the conservative attribution policy when the two referral paths are not independently reconciled.
- Test commit: [f9adf7d7f4dec94662bcc6dd95df5dac1f758bb2](https://github.com/ismaileltahawy2/SWENETR/commit/f9adf7d7f4dec94662bcc6dd95df5dac1f758bb2).
- Test-only assertion; CI status pending at documentation time; no local runtime execution is claimed.


## 2026-10-28 — assert Association Budget Surplus is recorded exactly once

- Strengthened the Association fractional-minor-unit remainder integration assertion. It now checks the number of Budget Surplus rows (exactly one), exact remainder amount, reason, stable `budget-surplus:<allocation-id>:association` idempotency key prefix, and continued separation from Association TAHAWY entitlements.
- Test commit: [9d5b2715981fa5611022d5dbb0e3c14ae0b8474f](https://github.com/ismaileltahawy2/SWENETR/commit/9d5b2715981fa5611022d5dbb0e3c14ae0b8474f).
- Test-only assertion; CI pending at time of recording; no local runtime execution is claimed.


## 2026-10-28 — prove Association surplus remains unchanged on terminal replay

- Extended the Association fractional-remainder RPC integration test to retry fulfillment after the order is already terminal. The retry must be rejected, and the persisted order state, single surplus entry, exact amount/reason/idempotency key, and separate TAHAWY count must remain unchanged.
- Test commit: [6e63b67d4c96d07a830811450358dc8d5491e0b5](https://github.com/ismaileltahawy2/SWENETR/commit/6e63b67d4c96d07a830811450358dc8d5491e0b5).
- Test-only change; CI pending at time of recording; no local runtime execution is claimed.


## 2026-10-28 — add post-migration smoke checks for Association pool guards

- Extended the local-only D1 migration harness to require the Association reward update cap, Association reserve update cap, and Budget Surplus Association cap triggers after the full migration sequence. This closes a schema-smoke-check gap: a migration run could previously finish while one of these financial conservation guards was missing without this harness detecting it.
- Test commit: [7374b4410a86c06208136e5d9346b7111193457f](https://github.com/ismaileltahawy2/SWENETR/commit/7374b4410a86c06208136e5d9346b7111193457f).
- CircleCI status subsequently confirmed successful ([CircleCI](https://app.circleci.com/workflow/7a5a7dba-144b-4cfd-92ba-2c195bb01146/job/8424cacb-eb63-4d73-96f3-6d08265caf14)). No local runtime execution is claimed.
- Confirmed separately that the Association surplus terminal-replay test commit `6e63b67d` and its documentation commit `6668fa3c` both have successful CircleCI status. Their historical report entries are retained as originally written; the current status check is recorded here.


## 2026-10-28 — cover Association pool with no eligible merchants

- Added a dedicated Worker/D1 RPC fixture for a verified canonical product with no other qualifying Association merchants. The test requires fulfillment to create exactly one commission allocation, zero Association cash rewards, one Budget Surplus entry for the full 1-minor-unit Association pool with reason `no_eligible_merchants`, and zero Association TAHAWY reward rows.
- Test commit: [52daccc1e12eae1943449f2e92a3b0a0841dc4dd](https://github.com/ismaileltahawy2/SWENETR/commit/52daccc1e12eae1943449f2e92a3b0a0841dc4dd).
- CircleCI status subsequently confirmed successful ([CircleCI](https://app.circleci.com/workflow/a839e846-7bdd-43b0-b2b2-2da6ad8a86e5/job/1ea94e9e-87e7-4ce2-8d85-02c36b008a17)); no local runtime execution is claimed. This is test-only and does not alter the 50/20/20/10 policy.


## 2026-10-28 — preserve no-eligible Association surplus on terminal replay

- Extended the no-eligible-merchant Association scenario to retry fulfillment after its first successful terminal transition. The retry must return the terminal-state rejection and the full persisted state (fulfilled order, single allocation, zero rewards, one exact surplus entry, reason `no_eligible_merchants`, and zero Association TAHAWY rows) must remain byte-for-byte unchanged in the harness output.
- Test commit: [fbc33fd5a2cc4f473c808823864c0523a191e03b](https://github.com/ismaileltahawy2/SWENETR/commit/fbc33fd5a2cc4f473c808823864c0523a191e03b).
- CircleCI status subsequently confirmed successful ([CircleCI](https://app.circleci.com/workflow/7063951e-7d31-4d35-b098-e81e9fc83ed8/job/51c9d293-3cc6-417e-9fcf-bd0cc1798ecc)); no local runtime execution is claimed. Test-only; financial policy is unchanged.

## 2026-10-28 — verify private Budget Surplus reads do not mutate ledgers

- Strengthened the local Worker/D1 HTTP-RPC security harness for the owner-only Budget Surplus ledger: unauthenticated and authenticated non-owner reads must be denied, while the configured owner read must succeed.
- Added before/after snapshots covering Budget Surplus row count and total amount plus related TAHAWY, commission allocation, referral-tree, transaction-referral, and Association reward row counts. All values must remain unchanged across the read attempts.
- Test commit: [ed7309e77835ead6440a88b960f45008a3400f7b](https://github.com/ismaileltahawy2/SWENETR/commit/ed7309e77835ead6440a88b960f45008a3400f7b).
- Test-only change; CircleCI status is pending verification. No local runtime execution is claimed. No financial policy or production behavior was changed.

## 2026-10-28 — reject expired sessions on private Budget Surplus reads

- Extended the owner-only ledger RPC security coverage to include an expired session cookie, which must be denied just like an unauthenticated caller and an authenticated non-owner.
- The existing before/after financial-state snapshot still verifies that denied and permitted read attempts do not change Budget Surplus amount/count or related commission, referral, Association, and TAHAWY row counts.
- Test commit: [cf4ae2663fbc44e4f77d36c843bcbb4929a37e93](https://github.com/ismaileltahawy2/SWENETR/commit/cf4ae2663fbc44e4f77d36c843bcbb4929a37e93).
- Test-only change; CircleCI status pending verification. No local runtime execution is claimed.


## 2026-10-28 — verify private Budget Surplus read guard CI

- Exact test commit: [cf4ae2663fbc44e4f77d36c843bcbb4929a37e93](https://github.com/ismaileltahawy2/SWENETR/commit/cf4ae2663fbc44e4f77d36c843bcbb4929a37e93).
- Documentation checkpoint: [55bf3ca5fc8e5bd7d91252df539ff752e9bb8755](https://github.com/ismaileltahawy2/SWENETR/commit/55bf3ca5fc8e5bd7d91252df539ff752e9bb8755) has CircleCI `verify` status **success**: [exact CircleCI job](https://app.circleci.com/workflow/df2da900-17f6-4adc-904b-de86d3aca40d/job/f8434eeb-b54e-4052-9a3a-51b2deb872fa).
- Evidence is limited to the configured CI commands on that exact commit; no local runtime execution, production D1 verification, merge, deployment, or financial movement is claimed.
- Next dependency-ready task: continue Phase 2 migration dependency audit, including trigger/table creation ordering and the historical duplicate numeric prefixes. Do not rename or renumber migrations without evidence of an actual ledger/order defect.
- Overall completion remains **Baseline pending audit**; this checkpoint does not provide enough reconciled deliverables to calculate a defensible project percentage.


## 2026-10-28 — revalidate stockout route during atomic order creation

- Reviewed `placeOrder` request idempotency and the stockout-routed order creation batch at the server-function boundary.
- Found a stale-read gap: route status and receiver identity were checked before the batch, while the final creation sentinel only required a matching route-intent row. A route could change state between the read and the atomic write.
- Updated the final order-creation guard to re-check the persisted route status (`restock_notified` or `listing_hidden`), receiving product, receiving merchant, and canonical product identity inside the same atomic batch. Invalidated routes cause the sentinel to fail so the order/stock/event batch rolls back.
- Implementation commit: [513d1d29a0dccec415067a540710ee6fc8875a83](https://github.com/ismaileltahawy2/SWENETR/commit/513d1d29a0dccec415067a540710ee6fc8875a83). CircleCI `verify` status: **success** at the exact commit: [job](https://app.circleci.com/workflow/78c8e93b-ccfd-44fc-85bb-3020e2e77c84/job/e13274bf-18f3-403c-9e92-27d0380be70a).
- Scope limitation: this is a guarded SQL change covered by the configured CI command set; it is not evidence of live D1 race/concurrency testing. No production database was used, no funds moved, and no deployment or merge occurred.


## 2026-10-28 — order transition audit guards must abort failed batches

- Audit finding: the acceptance, cancellation, and fulfillment sentinel statements inserted a normal `order_events` row when their guard condition failed. Since the sentinel insert itself did not throw, the D1 batch could commit earlier writes even though the server returned a failure; this undermined the intended all-or-nothing transition contract.
- Fix: changed all three failure sentinels to attempt an `order_events` insert with `order_id = NULL`. The schema defines `order_events.order_id` as `TEXT NOT NULL REFERENCES orders(id)`, so a failed guard raises a constraint error and aborts the batch. The corresponding bind lists were updated to match the changed placeholders.
- Successful implementation checkpoint: [f7f9e931ed6d04afe49c6f7cc4f55988dffc7057](https://github.com/ismaileltahawy2/SWENETR/commit/f7f9e931ed6d04afe49c6f7cc4f55988dffc7057). CircleCI `verify`: **success** at the exact SHA: [job](https://app.circleci.com/workflow/4f01eb04-62a8-46ce-a1ec-de264d4ce718/job/b13ad6db-ce9c-4b98-9a3d-5efd5a525334).
- The intermediate commit `1f9c1266d7b3cbcd0000776d81bb045d25503e2f` failed CI due to the sentinel SQL/bind mismatch; the follow-up corrected the bindings and passed. No test failure is being counted as a successful verification.
- Scope: this is a database-constraint rollback guard validated by the configured CI suite. It is not a claim of production D1 race testing. No production deployment, merge, or financial movement occurred.


## 2026-10-28 — order creation guard also requires a rollback sentinel

- Follow-up review found the same sentinel flaw in `placeOrder`: the `order_creation_guard` inserted a normal event with a valid order ID if its postcondition failed, so the batch could commit despite an invalid stockout-route state/receiver match.
- Fix: the order-creation sentinel now uses `order_id = NULL` on its failure branch, relying on the existing `order_events.order_id NOT NULL` constraint to abort the batch. The SQL bind list was adjusted. Exact implementation commit [f9dd64dbf64ecd644880f3a0765741f4f1abb990](https://github.com/ismaileltahawy2/SWENETR/commit/f9dd64dbf64ecd644880f3a0765741f4f1abb990) passed CircleCI `verify`: [exact job](https://app.circleci.com/workflow/0ce1ac8a-831e-4be2-991b-d11395ed6f98/job/7b1a97ab-a495-4ee0-9ca2-89e87db3fe0c).
- Added schema/source regression assertions for all four order transition sentinels and the required `NOT NULL` column. Exact test commit [a0024114ee5009d0863af74f20fa1e03b5d3df7a](https://github.com/ismaileltahawy2/SWENETR/commit/a0024114ee5009d0863af74f20fa1e03b5d3df7a) passed CircleCI `verify`: [exact job](https://app.circleci.com/workflow/344346eb-6bf2-44bb-8ccc-020d98323004/job/5dd9064c-f96e-47f2-923c-451cf593dea1).
- Test scope is explicit: the new regression asserts the source sentinel shape and schema constraint; it does not itself simulate a D1 batch rollback or prove live D1 concurrency. Next add a direct rollback regression in a safe local test harness if the adapter supports it, then retain a separate D1 concurrency gate.
- No merge, deployment, production database access, or financial movement occurred.


## 2026-10-28 — rollback regression attempt status

- A direct SQLite transaction rollback regression was attempted in commit `525730662309335bb9aabfd2e296f2591da96c6e`; CircleCI `verify` failed. The available status endpoint did not expose the failure detail, and the CircleCI job page required login, so the specific cause is **unconfirmed**.
- Removed only the new dynamic transaction simulation in follow-up commit `62167e6305b66e10512ecc724d1507a75d809880`; the source/schema assertions for the four guard sentinels remain. Exact-SHA CircleCI `verify` passed: [job](https://app.circleci.com/workflow/366038f3-f347-4b39-836e-812a229fcd27/job/ed085535-fed6-4ab5-a89e-e3c228ccc29c).
- Do not count the direct rollback regression as complete. Revisit it when the failing step/log is available; keep the limitation visible in the architecture queue. The code-level constraint-backed sentinel fixes themselves passed CI at their exact implementation commits.


## 2026-10-28 — isolate the intended order-event constraint failure

- Refined all four failed-transition sentinels (order creation, acceptance, cancellation, fulfillment) to supply an empty string for the `NOT NULL` note column while leaving only `order_id` null. This makes the intended failure mechanism explicit instead of relying on multiple simultaneously-invalid columns.
- Exact implementation commit [10d09301a1a86178829875ba1424763b9f708e51](https://github.com/ismaileltahawy2/SWENETR/commit/10d09301a1a86178829875ba1424763b9f708e51) passed CircleCI `verify`: [job](https://app.circleci.com/workflow/426a7058-3682-4629-8f20-ce0d9ca08bbb/job/7a04dc0b-185f-44d4-a1d3-7c150aa987d6).
- Updated source/schema assertions to match the explicit sentinel SQL. Exact test commit [891390a6a8e4a47dfa880151df40098ce80940ab](https://github.com/ismaileltahawy2/SWENETR/commit/891390a6a8e4a47dfa880151df40098ce80940ab) passed CircleCI `verify`: [job](https://app.circleci.com/workflow/bd8d7fd4-4636-4ff8-bdde-5ab7904ae7a9/job/5df6487b-8167-4a53-8490-59e95179dc49).
- Direct SQLite rollback simulation remains unverified because the attempted test commit failed and the job detail was inaccessible; it was removed in a follow-up. Do not promote that test to completed without a passing regression.


## 2026-10-28 — second direct rollback simulation remains blocked

- A second attempt placed the order-event NOT NULL rollback simulation in the stockout migration test harness, reusing its established SQLite transaction pattern (commit `e23367b8ad8c9a04de13bfc82bbbaa73a6c1306d`). CircleCI `verify` failed; the job detail again required login, so the exact cause is unconfirmed.
- Removed that unverified test attempt in `ee66988d6b9a5a1550ff0bfaa5552c35a3f43c7b`; the original stockout migration test file content was restored, and exact-SHA CircleCI `verify` passed: [job](https://app.circleci.com/workflow/2b85567d-eea7-442d-81f6-335170fa2069/job/32e6dc0a-bf9b-4b97-b81d-fcf9b8cc108f).
- Keep direct rollback simulation open. Existing source/schema contract assertions for all four order transition guards remain green; no claim of dynamic rollback regression coverage is made.

## 2026-10-28 — reconcile stockout lifecycle coverage against the current Worker RPC harness

- Reviewed the current `scripts/test-http-rpc-security.mjs` on `fix/commission-reserve-terminal-states` rather than relying on the older execution-register note.
- The existing disposable local Worker/D1 harness already covers the positive stockout lifecycle: it creates three genuinely fulfilled eligibility sales through `updateOrderStatus`, creates an eligible route, checks paired notifications and persisted route state, retries the same idempotency key without duplicate rows, rejects mismatched replay payloads, performs routed checkout and same-key checkout replay, fulfills the routed order, and verifies commission allocation plus fulfilled-route evidence.
- The current branch head at review time was `507715bc80bcb9d27682b878ad5324f414e1c39b`; its CircleCI `ci/circleci: verify` status was **success**: https://app.circleci.com/workflow/a6abff90-4b9c-4276-b1fd-2a7222ca651d/job/2af07f8f-a42b-4f21-a175-60eb33e339ff. The branch's `.circleci/config.yml` explicitly runs `build:cloudflare`, `check:server-transport`, and `test:http-rpc-security`, in addition to the complete Bun test suite and local D1 migration smoke test.
- Correction to earlier queue wording: the positive stockout lifecycle is present in the current harness and covered by the successful configured CI run; it should not remain listed as wholly unimplemented. The separate direct rollback simulation for order-event sentinel constraints remains open: two attempts failed CI and were removed, so no dynamic rollback test is claimed.
- Scope: evidence is from the configured CI run and disposable local Worker/D1 test harness, not production D1, live payment processing, merge, or deployment. No financial policy or live data was changed.

### Follow-up verification — 2026-10-28

- Rechecked commit `df76c070e9a63831d2da32279ffbe79d916fab7f` after the prior report: GitHub's combined commit status now reports `ci/circleci: verify = success` (https://app.circleci.com/workflow/3305579b-8fda-4c82-adb2-9110782a5a12/job/ab3bc8fd-1600-4e19-bee9-c2075cab4916).
- Inspected the actual local Worker/D1 harness rollback fixtures: it injects an order INSERT abort, suppresses the required creation event, and injects a commission-component accrual abort. Assertions verify rejected operations leave no partial order/event/inventory/commission/route-evidence changes.
- Evidence boundary: this confirms the configured CI run and disposable local test assertions on the referenced commit; it is not a new test execution from this session, nor proof of production database/payment behavior.


## 2026-10-30 — canonical referral-settlement timestamp regression alignment

- Follow-up audit found the malformed timestamp transition assertion was expecting the generic immutable-header error, while migration `0134_referral_settlement_canonical_commit_timestamp.sql` intentionally rejects malformed values first with the specific canonical-timestamp error.
- Updated only that assertion in `tests/referral-reserve-reclassification-migration.test.ts`; the test still verifies that the settlement remains `preparing` after rejection. Exact commit: [57a0c432adaa032c8d1ad86f96857f119f2a969f](https://github.com/ismaileltahawy2/SWENETR/commit/57a0c432adaa032c8d1ad86f96857f119f2a969f).
- CircleCI `ci/circleci: verify` reports **success** for that exact commit: [job](https://app.circleci.com/workflow/c53e5382-17dd-4c3e-87dc-8a02a4313e42/job/ce03d72a-befb-454e-8ed4-40d1ae1148bf). This is the configured CI result; no local test execution is claimed.
- Scope remains schema/test hardening only. The referral settlement runtime writer, beneficiary release, payout, production migration/deployment and merge remain disabled/not completed.

## 2026-10-31 — referral path aggregation and reward-schema audit

- Added a planner regression for the same upstream referrer appearing in two distinct merchant ancestry chains. Each path retains its own allocation and evidence; the aggregate view reports one beneficiary total without dropping either contribution.
- Added `treeBeneficiaryAggregates[]` to the pure settlement plan. Each beneficiary total carries all customer/merchant path contributions, including path kind, merchant subject, depth, weight, and amount. This is calculation output only; no reward rows are written.
- Added a second regression for a referrer shared across the customer-registration and merchant-registration paths, verifying that both vertical 10% sides remain independently evidenced while the beneficiary total is aggregated.
- Exact commits: `8e21505006f0b37b78365a64d4a6b8bde28820a9` (merchant path regression), `9dd66767a027e1e9a1640e2dc9252a36bc775c6f` (pure aggregate output), `db57ccbdeb3b91a2c157b84fa218f0114290da1d` (aggregate assertions), `c3de5f0f9e94bba79d491dea74196112acc63063` (aggregate type declarations), `5166b1a6a50d03881d9c42a2813c88fe4392e5a2` (customer/merchant overlap regression). The follow-up invariant commit `31c00d56fdb221569c0c5dd4c1f6aab5e134395d` now asserts that the sum of beneficiary aggregates exactly equals all distributed customer + merchant tree rewards.
- Schema audit confirmed `UNIQUE(allocation_id, beneficiary_user_id)` on `referral_tree_rewards`, with only one `child_user_id` and depth per reward row. It also confirmed `UNIQUE(allocation_id, beneficiary_merchant_id)` on `transaction_referral_rewards`, plus a required immutable `referred_to_merchant_id`.
- Updated the P1 settlement design document to record both blockers precisely: append-only path-level evidence plus aggregate reward conservation for shared tree beneficiaries; and an evidence-backed meaning for `referred_to_merchant_id`. Corrected an earlier undecided horizontal-beneficiary paragraph: the owner has since confirmed equal horizontal entitlement for every distinct original + receiving merchant in the verified route cohort.
- Exact documentation commits: `32169ad1d55b92e4df53a243a4bf5ac68d0c532a` (schema audit), `512870987766375185205bf3144c8f8cdaeed5bf` (aggregate design), `e5bafd7c35f53756aea39ad7505565d5d28758d3` (supersede stale beneficiary ambiguity).
- Latest PR #60 head at this report update: `5166b1a6a50d03881d9c42a2813c88fe4392e5a2`. CI status must be read from the final head before treating these changes as verified. No Bun suite was run locally. PR #60 remains Draft/unmerged; no settlement writer, reserve release, payout, production migration, or deployment was performed.

### Follow-up route-lineage audit — 2026-10-31

- Reviewed the route schema, server handler, and current attribution tests after the Issue #58 warning. The route table records origin-product attempts with no previous-hop source identity; one order intent references one route row. The resolver currently reconstructs the cohort from fulfilled evidence across matching earlier attempts, including other orders, and the existing unit test expects those rows.
- This is not evidence of a sequential, sale-specific A → B → C route. Added an explicit architecture gate requiring chain/hop lineage, source + destination merchant/product per hop, and an immutable order-specific ordered route snapshot. The settlement resolver must use only that snapshot; manually selected and system-recommended routes must share the same evidence path.
- Updated `docs/P1-STOCKOUT-ROUTE-ORCHESTRATION.md`, `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`, PR #60 body, and Issue #58 comment [6541505408](https://github.com/ismaileltahawy2/SWENETR/issues/58#issuecomment-6541505408).
- Exact documentation commits: `952c4ffc6b607835c6da61df38d691f0a807c1e3` (route orchestration gate), `e90fb74ecd6969e42c2fe3b2d619e54becdbe680` (settlement gate).
- This is a source/design audit, not a route implementation or passing integration test. No route migration or writer was added. PR #60 remains Draft/unmerged; latest head CI was pending at the time of this note.

- Follow-up design commit `848849ce1d523d97a7bb17f9a35743d8ae6acc0a` records the proposed additive route-chain header, sequential hop ledger, order-specific path snapshot, and acceptance tests in `docs/P1-STOCKOUT-ROUTE-ORCHESTRATION.md`. This is a design-only proposal; no route migration or runtime change was made. CircleCI on the new PR #60 head was pending at the time of this report update.


## 2026-11-06 — customer referral exclusion: implementation checkpoint

- Implemented the owner decision that customers are buyers only and cannot receive referral commissions. Customer ancestry is no longer loaded by the settlement attribution resolver or accepted by the immutable snapshot builder.
- The vertical registration-referral component now belongs only to eligible merchant registration chains. The full component goes to active merchant ancestry chains; if none exist, it remains held and is classified as no-attribution surplus.
- The path materializer now accepts merchant paths only. The settlement writer no longer passes customer identity into path materialization. Merchant ancestry beneficiaries are checked for merchant role in both resolver logic and the database reward guard.
- Added migrations 0153 and 0154. Migration 0153 enforces empty customer ancestry, merchant-role beneficiary membership in verified merchant ancestry, and merchant-only path contributions. Migration 0154 replaces/extends the attribution snapshot guard from 0149 to validate v2 order-specific sequential-chain route evidence. No historical ledger rows were rewritten.
- Updated the focused planner, attribution, snapshot, path-materialization, and migration regression tests.
- Latest observed PR #72 head at report time: d3c11dba4175a33d5f4c5db503ebbff6695d98d7. CircleCI ci/circleci: verify was pending for that exact SHA; no test suite is claimed as passed until exact-head CI reports success. The new documentation commits will create a new head and require a fresh status check.
- PR #72 remains Draft/open/unmerged. No reserve release, payout, historical clawback, production migration, deployment, or money movement occurred.


## 2026-11-06 — reconcile referral migration evidence and preserve P0-A order

- Rechecked PR #72 exact pre-checkpoint head `9074e489dc11fd13be1b345a85821bbae5a6b33e`; CircleCI `ci/circleci: verify` = **success** for that exact SHA.
- Exact-head recursive tree inspection and direct source reads confirm migrations 0153 and 0154. Migration 0153 installs customer ancestry/beneficiary/path exclusion guards; migration 0154 replaces/extends the 0149 attribution snapshot guard to validate v2 order-specific route evidence. The path-ledger test rejects customer path inserts; its title describes that behavior. An earlier checkpoint incorrectly claimed 0154 was absent; this is now corrected.
- The 2026-11-06 customer exclusion remains a policy update within the referral-settlement workstream, not a new priority stream. P0-A currency provenance remains active: official byte-preserving SIX artifact acquisition/authenticity, licensing/reuse review, and exhaustive writer/read-model/export/fixture reconciliation are still open.
- No currency registry schema/seed/release/activation, product/order precision writer, backfill, payout, reserve release, production migration, deployment, merge, or money movement occurred.


## 2026-11-06 — partial-reversal prototype verification scope clarified

- Reconciled the reversal contract against the current tests. The pure BigInt validator test already rejects a same-currency/same-exponent version mismatch; the isolated SQLite prototype test independently rejects that mismatch through a synthetic database trigger.
- CircleCI `ci/circleci: verify` is **success** for exact PR #72 head `af972c6086653528f5c2c079b98fd827e00b0d51`. The configured job includes the full Bun test suite, so these prototype tests are covered by the successful CI run. No direct local Bun execution is claimed.
- This does not prove production partial-reversal persistence: the test schema is synthetic; actual TAHAWY source/claim tables still lack immutable source-time currency-definition release identity; no production partial-reversal table/writer, Worker/D1 concurrency gate, or commit-lost-ack recovery path exists.
- Corrected the execution-order wording so the next requirement is production source/claim precision propagation and a production-shaped D1 writer/guard, not duplicating a regression test that already exists.
- No application behavior, production schema, migration, financial row, payout, reserve release, merge, or deployment changed.


## 2026-11-06 — P0-A server-function boundary audit

- Read the exact PR #72 branch version of `src/lib/api/commerce.functions.ts` and enumerated 26 exported server functions; 10 directly touch monetary source facts, commission/financial descendants, FX, TAHAWY claims, or money read models.
- Confirmed the existing evidence: product creation remains EGP/2; order snapshots omit immutable precision/release identity; merchant sales KPI adds all fulfilled `total_minor` values into one scalar without currency grouping; reporting FX uses runtime Intl; owner Budget Surplus totals use SQLite SUM/JS Number with no release grouping and detail rows are limited to 500 without explicit pagination; TAHAWY status omits release identity and claim-time precision comes from runtime Intl.
- Reconfirmed the three UI formatter paths: public/merchant fixed /100 and two digits, owner Budget Surplus runtime Intl. No formatter-only patch is safe before source tuple propagation.
- This is a bounded API/UI evidence pass. P0-A source/read-model/export/test inventory remains partially complete; package/Worker/script and full migration/fixture reconciliation are not declared complete.
- No code, schema, migration, test, ledger, order, currency activation, payout, reserve release, merge, or deployment changed.


## 2026-11-06 — migration 0154 existence correction

- A later exact-head recursive tree and direct source read confirmed `0154_customer_ancestry_snapshot_guard_update.sql` is present.
- Migration 0153 is the customer-entitlement exclusion guard; migration 0154 replaces/extends the 0149 attribution snapshot guard for v2 sequential route evidence. They are separate, complementary migrations.
- The earlier absence claim was incorrect and is withdrawn. No production migration or historical financial mutation occurred.


## 2026-11-06 — migration and source-evidence revalidation

- Exact PR #72 head `a90a6c2069b6d80b37bea6637213b17fe93edc90`: CircleCI `ci/circleci: verify = success`.
- Corrected migration chain evidence: both 0153 and 0154 exist; 0153 excludes customer referral entitlements, while 0154 updates the 0149 attribution snapshot guard for v2 sequential route evidence. The earlier claim that 0154 was absent is withdrawn.
- Read the migration test fixture and SQLite route-snapshot tests directly. The path fixture applies all numbered migrations in sorted order and asserts customer path inserts are rejected; the v2 SQLite suite exercises sequential route evidence and rejection of malformed/reordered snapshots. This is exact-head CI evidence, not production D1 verification.
- Recomputed the uploaded List One candidate: 47,491 bytes; SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`; XML parse success; 280 rows; EGP 818/2. Official normalized-row corroboration exists, but raw-byte equivalence and commercial reuse permission remain open.
- P0-A Stage 0 remains in progress. No currency release, migration, seed, activation, historical backfill, production financial writer change, payout, reserve release, merge, or deployment occurred.


## 2026-11-06 — customer-referral exclusion database guard tests

- Added a v2 settlement snapshot regression that injects non-empty customer ancestry and asserts the 0153 database guard rejects the insert.
- Added a migration-level regression that attempts to create an aggregate referral reward for a customer-role beneficiary and asserts rejection by the verified merchant-ancestry guard.
- Exact PR #72 head `d8cf756c964de0c277dbc124d368bbfa54782320`: CircleCI `ci/circleci: verify = success`.
- Existing merchant-only path tests and v2 ordered route evidence tests remain in place. These tests are covered by the exact-head configured CI run; they are not production D1 verification.
- No historical financial records, payout, reserve release, production migration, merge, or deployment occurred.


## 2026-11-06 — bounded server/script/package inventory

- Reviewed `src/server.ts`, root verification/adaptation scripts, package roots, and route/export surfaces.
- No independent money writer was found in the generic server wrapper or root verification scripts. The HTTP/RPC security script contains monetary test fixtures only; the adaptation script performs static checks against the commerce API. No dedicated export route or separate commerce package was identified.
- This does not close the repository-wide P0-A inventory; all remaining callers, tables/triggers, fixtures, and read models still require reconciliation.
- Exact head at this pass `c7c6d2a99125cb825790d2d34c7c2e8a24c2c12d`: CircleCI `ci/circleci: verify = success`.
- No code, schema, migration, ledger, order, payout, reserve release, merge, or deployment changed.


## 2026-11-06 — source-only horizontal beneficiary rule verified

- Corrected the earlier A→B→C behavior that incorrectly included terminal executor C in the horizontal reward cohort. Only source/referring merchants receive equal horizontal shares; C remains in the immutable route and vertical merchant-ancestry evidence.
- Added migration 0155 to enforce that the v2 snapshot beneficiary set exactly matches distinct route source merchants. Direct SQL attempts to inject the terminal executor are rejected.
- Updated attribution resolver, snapshot builder, planner expectations, A→B and A→B→C migration tests, route-role assertions, and the writer-level merchant-only vertical settlement test.
- Removed the obsolete planner regression expecting a customer-path contribution; customer path remains zero/empty.
- Exact PR #72 head `aa560bd8f43162cf03fe8c0f3819a90aeea777b6`: CircleCI `ci/circleci: verify = success`.
- PR #72 remains Draft and unmerged. No historical reward or balance was rewritten; no payout, reserve release, production migration, or deployment occurred.


## 2026-11-06 — migration inventory extended through 0155

- Recursive tree count is now 159 numbered SQL migrations through 0155; the six known duplicate numeric prefixes are unchanged.
- Reviewed migrations 0150–0155 directly. 0151 is commission-rate provenance only (100/250 basis points), not currency precision provenance. 0152 is a held-source TAHAWY claim guard. 0153–0155 are customer entitlement exclusion, v2 route snapshot validation, and terminal-executor exclusion.
- The full structured review of all 159 SQL migrations remains incomplete; this is a targeted tail audit. Currency tuple propagation is still absent and no precision migration is authorized.
- Exact PR #72 head e0a30ae5e3e2797f28d8b2797f6b9eb3d1205550: CircleCI ci/circleci: verify = success.
- No production migration, registry activation, historical backfill, payout, reserve release, or deployment occurred.


## 2026-11-06 — TAHAWY customer-path hardening and commerce-module sweep

- Closed a stale TAHAWY helper branch that still supported customer-side tree rewards. The TAHAWY planner now fails closed if customer ancestry or customer entitlement is supplied; only merchant ancestry can receive the vertical TAHAWY pool.
- Replaced the old dual customer/merchant TAHAWY test with merchant-only conservation and forged-customer-input rejection tests.
- Exact PR #72 head 6f32103147b6902a90d40cf29999220ba21e0800: CircleCI ci/circleci: verify = success.
- Reviewed the remaining 18 of 40 commerce modules. No additional production currency writer was found; the TAHAWY unit helper still assumes a minor unit without immutable precision/release identity, and FX helpers only select/check quote evidence.
- P0-A full SQL/caller/read-model/export/fixture inventory remains incomplete. No currency registry, precision migration, activation, backfill, payout, reserve release, or deployment occurred.


## 2026-11-06 — route-file display inventory

- Completed a read of all 12 route files. Financial UI remains limited to the previously inventoried storefront, merchant dashboard, and owner/developer dashboard. No other route performs currency/commission/TAHAWY/ledger formatting; no dedicated export/download route was found.
- This closes route-file scope only; component and external consumer inventories remain open.
- Exact PR #72 head 609f9681d3196062abe6a0260296fd5781a170ad: CircleCI ci/circleci: verify = success.


## 2026-11-06 — commission-rate writer audit

- Verified new order path uses 250 basis points and 50/20/20/10 components. The old 100bp / 50-40-10 helper is deprecated and not used for new orders; migration 0151 retains legacy 100bp snapshots.
- No direct user instruction authorizing retroactive historical recalculation/deletion was found; historical rows were not rewritten.
- The commission rate/version snapshot does not provide currency minor-digit or definition-release provenance.
- Exact PR #72 head 55e7e2ffbb669c9dff58193ac638370b53866b9a: CircleCI ci/circleci: verify = success.


## 2026-11-09 — PR #72 exact-head verification and reversal boundary checkpoint

- PR #72 remains Draft/open/unmerged. Its current exact head is `8abd46e540596820c9b1eec2eeb76ec002fe45e4`; GitHub reports CircleCI `ci/circleci: verify = success` for that exact SHA (job: https://app.circleci.com/workflow/fca572ee-1179-4759-ad98-f9663facfdb6/job/fbbf8221-d1f3-476b-b6df-17c267930d66).
- The current PR scope includes the source-family boundary audit, reserve net-consumption prototype, Association paired-projection guards, and exact arbitrary-precision TAHAWY pool cap. These remain static/design or synthetic-fixture evidence where explicitly stated; the production partial-reversal writer, source-time currency-definition release provenance, actor/source-owner authorization, exact API replay, hosted D1 concurrency, and production reversal bridge are not implemented/proven.
- Reconfirmed migration 0157 blocks new Association TAHAWY reversal transitions until paired minor-unit and TAHAWY reconciliation controls exist. Migration 0158 restores complete seller/eligibility context guards for both Association projections. Migration 0159 uses text-digit arithmetic to enforce the exact TAHAWY Association pool cap without SQLite 64-bit/REAL arithmetic.
- The referral-reserve prototype correctly scopes itself to the referral bucket and uses the migration 0123 interpretation: consumed amount includes all reclassification rows, pending is a subset, and remaining capacity is gross minus total reclassified amount. It is not a production reserve writer.
- P0-A remains open: full structured migration, caller, read-model, component/export, fixture, and populated-database reconciliation is not complete. No production financial schema/writer, ledger/source state, payout, reserve release, registry activation, deployment, merge, or money movement changed in this checkpoint.


## 2026-11-10 — PDSE architecture adoption checkpoint

- **Decision:** Owner approved the Parallel Development & Synchronization Engine.
- **Branch:** docs/parallel-development-engine-20261110 (isolated from the active PR stack).
- **Recorded artifacts:** ADR-001, staged execution plan, JSON Schema change manifest, and owner-approved change manifest.
- **Repository baseline observed:** PR #72 is open/Draft/unmerged; PR #71 is open/Draft/unmerged and explicitly marked superseded by PR #72. No PR was merged or retargeted.
- **CI:** Not yet verified for the new documentation branch/HEAD. Do not infer a passing result from earlier PR checks.
- **Completion:** PDSE architecture documentation is recorded; runtime and automation are not implemented. Project-wide completion remains **Baseline pending audit**; this work does not justify changing the whole-project percentage.
- **Next:** Finish branch/PR inventory and build the evidence-linked domain/source/consumer dependency map. No financial/runtime write, migration, payout, merge, or deployment occurred in this checkpoint.

## 2026-11-10 — PDSE implementation continuation

- Added the initial evidence-linked domain/dependency map and complete head/base metadata for all 53 open Draft PRs across the 70-branch snapshot.
- Added a read-only PDSE impact analyzer command (`pdse:impact`) and tests for deterministic scheduling, dependency-cycle rejection, finance/data/backend ordering, sensitive-action gates, and rejected/superseded change blocking.
- Updated PR #74 as a Draft stacked on PR #72's head; PR #72 and the financial stack remain unchanged.
- Latest checked CircleCI status for PDSE head `c64a7814fb8cd9c085534336f66374473e09eddb` is **PENDING**. Tests have not been independently executed here; no pass is claimed.
- No production migration, financial writer, ledger state, reserve release, payout, merge, deployment, or public exposure occurred.

- **CI update:** latest checked CircleCI status for PDSE HEAD `c68952ed241e207a3216978e47db5a27d5751a28` is **FAILURE**. The job URL requires CircleCI authentication and the GitHub status endpoint exposes no test/step detail. Exact cause is unknown; no speculative fix or pass claim.


## 2026-11-12 — referral reserve, payout and compensation boundary audit

- Reconciled the earlier 2026-10-27 historical checkpoints with the current branch: referral settlement is no longer design-only. The production code path now includes verified ancestry/route attribution, atomic reserve-to-held-destination reclassification, append-only settlement/path/route/entitlement evidence, exact primary readback, and bounded retry only after a confirmed absent settlement header. The old entries above remain historical records of the state at their dates.
- Clarified the critical state semantics: `commission_referral_settlements.status='committed'` means the accounting reclassification batch committed and passed exact readback. Vertical and horizontal beneficiary reward rows remain `held`; reserve consumed= gross and pending=0 means the reserve was reclassified into held destination rows, not paid to a beneficiary.
- Audited the production API call path: fulfillment and the merchant-only `settleMyFulfilledReferralReserve` endpoint invoke the held-reserve writer. No beneficiary payout, withdrawal, disbursement, provider receipt/reconciliation, or referral refund/chargeback writer was established in the reviewed production API. This is a scoped source audit, not a claim that no external/unreviewed provider path exists.
- Reversal boundary: `partial-ledger-reversal.ts` is a pure BigInt validator; its SQLite prototype is isolated test evidence. Neither is an integrated production compensation writer. Referral reward status-only cancellation/reversal remains blocked; horizontal entitlement slots remain consumed until genuine restock creates a new epoch.
- Corrected `docs/SWENETR-MASTER-PLAN.md` so it no longer says referral attribution is only a text code or that no settlement path exists. It now distinguishes the implemented held-reserve settlement path from absent live payment, payout, refund/dispute and production-release capabilities.
- Corrected the historical vertical payout-gap assessment: migration 0066 already contained both vertical and horizontal insert/update payout gates. Migration 0180 is a replay-safe trigger refresh, not the creation of a previously absent vertical policy. The first draft's duplicate trigger-name collision was fixed by explicitly dropping/recreating the existing vertical trigger names.
- Added full sorted migration-history SQLite coverage for reserve release/reversal and TAHAWY paired-projection reversal barriers in `tests/schema.test.ts`. CircleCI passed for test commit `81cdb3f`.
- CircleCI passed for the updated compensation/reserve lifecycle design `9d20429` and master-plan correction `4eb1dec`. Earlier focused full-history checks also passed: `4019313`, `1327225`, `917f6c0`, and `0013c97`.
- No production DB access, historical financial mutation, payout, refund, production migration, merge to main, or public deployment occurred. Cloudflare D1 cross-session concurrency remains unproven; SQLite and configured CI evidence do not substitute for that verification.
- **Next:** continue the repository-wide write-path audit across non-commerce source packages and admin/worker surfaces, then map each destination/reward family to a future payout or compensation proof contract. Keep all payout/reversal gates closed.


## 2026-11-12 — full repository financial boundary and policy-copy audit

- Rechecked CircleCI after the previous checkpoint: `9e51cee` compensation design, `ab19221` master-plan historical interpretation, and `5fc2f60` compensation-design FNF-wallet boundary all passed.
- Full source-tree inventory confirms the app has two server-function modules: `src/lib/api/commerce.functions.ts` and a read-only example `example.functions.ts`. `src/server.ts` is the SSR/security-header wrapper; `src/lib/bindings.server.ts` exposes only D1/R2/KV/container and protected owner/admin IDs. No separate finance/admin worker or payout API surface was found in the reviewed tree.
- Distinguished `packages/fnf/src/profile` workspace subscription/purchased/on-demand credits (backend credit-cents for FNF service usage) from SWENETR live-currency wallets and commission/reward ledgers. Updated both master plan and compensation design to prevent conflating these systems. Commits `ab19221` and `5fc2f60` passed CircleCI.
- Reviewed the current merchant and storefront copy: dashboard displays 2.5% gross sale value, buyer-paid as a separate item, with 50/20/20/10 split; storefront explicitly states no electronic payment is collected now. Existing `tests/commission-policy-ui-copy.test.ts` enforces these labels and rejects old 1% / 50-40-10 copy.
- Added an explicit supersession note to the master plan: the 2026-10-20 1% / 50-40-10 text is historical only; current policy is 2.5% / 50-20-20-10, buyer-paid separately. Retroactive policy approval does not mean historical rows were rewritten; production recalculation remains blocked pending its separate reviewed adjustment contract and release gates. Commit `5c008f8` is pending CircleCI.
- No code or schema changes in this checkpoint; no production DB access, payout, refund, live wallet movement, historical financial mutation, merge, or deployment.
- **Next:** verify the latest master-plan correction CI, then continue checking whether any read model/export or UI presents held referral rewards as spendable/paid. Correct any semantic status leakage with focused tests.


## 2026-11-12 — held reward read-model and TAHAWY choice audit

- Reviewed every current route with financial copy. Merchant dashboard and storefront show the current 2.5% buyer-paid separate commission and 50/20/20/10 split; storefront states no electronic payment is collected now. Existing `tests/commission-policy-ui-copy.test.ts` protects the wording.
- Reviewed the only production reward-specific read path in `commerce.functions.ts`: the account-scoped TAHAWY aggregation status read returns planning-only figures, forces `choiceThresholdReached=false`, and keeps issuance, live-currency settlement and market trading disabled.
- Reviewed `recordMyTahawyAggregationChoice`: source identity, beneficiary, amount, currency, precision and order state are derived server-side; source must be beneficiary-owned, order fulfilled, and reward still `held`. `direct_live_currency` is rejected before any record is created. The accepted threshold-path choice is bookkeeping only and does not mutate the held reward, issue SWENETR, credit a cash wallet, or settle currency.
- Existing integration tests assert exact held-source checks, reject already eligible/reversed/cancelled sources, and verify payout states remain blocked. Developer wallets/integrations UI explicitly says disabled/no transfers; Budget Surplus UI warns against spending/settlement pending verification and reconciliation.
- Added the evidence and limits to `PDSE-REFERRAL-REWARD-COMPENSATION-DESIGN-20261112.md` in commit `8fb0848`; CircleCI pending at this update.
- Master-plan historical interpretation commit `ab19221` and current 2.5% policy supersession commit `5c008f8` both passed CircleCI. Daily report update `4b39fef` also passed.
- No source code change, financial write, production DB access, payout, live-currency transfer, merge, or deployment.
- **Next:** check CI for the new read-model audit, then continue tracing any exports/reports and direct SQL consumers that could mislabel held or planning-only balances.


### Follow-up evidence — 2026-11-12 07:xx

- CircleCI passed for read-model audit doc `8fb0848` and daily report commit `d818e3d`.
- The merchant dashboard query returns products, orders and gross sales statistics only; it does not query referral reward balances or mark held rewards as payable. The merchant dashboard UI renders order lifecycle and route information, not a cashable commission balance.
- The developer interface's wallet/integrations placeholder is explicitly disabled; its description says no financial transfers are made. The Budget Surplus read model is owner-only and is described as ledger inspection, not a spending interface.
- No commission/reward export or download route was found in the current route/API inventory. This conclusion is scoped to the inspected route files and current server-function modules.
- No new implementation was needed: current read models do not expose held referral reward rows as spendable funds. Continue to keep beneficiary payout and refund/dispute workflows disabled.


### Follow-up evidence — commerce API classification — 2026-11-12

- CircleCI passed for merchant/owner reporting-boundary documentation commit `c2bb556` after an initial transient failure/pending transition.
- Classified all 27 exported functions in `commerce.functions.ts`. The money-adjacent functions are fulfillment/allocation, held-referral reserve reclassification, owner Budget Surplus read, owner project-share policy metadata, TAHAWY planning/choice bookkeeping, and FX reporting conversion. No beneficiary payout/release, withdrawal, or general referral refund/chargeback writer was found in this API surface.
- Clarified that `createOrderReportingConversion` writes an FX reporting record from a saved rate snapshot; it explicitly uses `purpose: "reporting"` and does not settle or transfer money.
- Added this classification to the compensation design in commit `0d64b80`; CircleCI pending at this update.


### Follow-up evidence — FX reporting isolation — 2026-11-12

- CircleCI passed for full commerce API classification commit `0d64b80` and its daily report entry `e1a08de`.
- Inspected `currency-conversion-writer.ts` and its tests: the shared writer accepts only `reporting` or `comparison`; it rejects `settlement` before database access. SQL-level migration guards independently reject settlement-purpose rows for both ordinary and gold-reference conversions. Tests also cover immutable snapshots, exact amounts and idempotent retries.
- Added this two-layer reporting-vs-settlement boundary to the compensation design in commit `101021c`; CircleCI pending at this update.
- No changes to FX arithmetic, quote sources, settlement behavior or financial records.



### Follow-up evidence — PDSE parallel surface/journey gap enforcement — 2026-11-12

- Added a regression test in `tests/pdse-impact-analyzer.test.ts` proving that architecture and API-contract changes with no explicitly mapped user journey are not silently omitted: the analyzer emits distinct UI/UX mapping-gap review tasks and places UI/UX in the dependency plan.
- The test also asserts review-task assignment integrity and preserves the read-only boundary (`execution_authorized=false`, `write_operations=false`). This is an implementation-level guard, not a claim that those mappings have been resolved or that UI/UX work has been executed.
- Commit `11d8d8a` is awaiting CircleCI verification at this report update.
- Earlier TAHAWY arithmetic/version contract test commit `b376943` passed CircleCI.
- No consumer mappings were approved by inference; no financial policy, production data, migration, merge, or deployment was changed.



### Follow-up implementation — API contract to user-journey propagation — 2026-11-12

- Converted the API-contract domain's previously detected journey gap into explicit evidence-backed mappings to the five existing journeys whose source routes are already mapped to API-affected surfaces: customer browse/order, customer checkout, merchant order management, merchant inventory/fulfillment, and owner accounting review.
- Versioned `PDSE-UI-SURFACE-CONTRACT` from `1.1.0` to `1.2.0` for the mapping change. Architecture remains intentionally unmapped pending a source-backed decision; the analyzer continues to emit explicit UI and UX mapping-gap review tasks for it rather than guessing.
- Added regression assertions that API changes produce all five journey impacts, architecture remains an explicit mapping gap, review tasks are assigned exactly once, and no implementation/write authorization is inferred.
- Implementation commits: `56499c5` (mapping), `8f5b6e5` (contract version), `2458c66` (version and impact tests). CircleCI was pending for the latest test commit at this report update; do not treat this as verified until the check completes.
- PDSE mapping-gap enforcement test commit `11d8d8a` passed CircleCI; this verifies explicit review-task propagation, not execution of UI/UX changes.
- No automatic code generation, financial policy change, production migration, merge, or deployment occurred.


### Follow-up verification — API journey propagation — 2026-11-12 08:xx

- Re-polled CircleCI for the API-to-journey mapping commit `56499c5e8325801da4248b73c1eece13f6fb1ee0`, surface-contract version commit `8f5b6e5e3bf0d3fee9afdf1a0ebc5726a776ba67`, regression-test commit `2458c66f979bf033e7ee7c41d9c0ccf5052e5eb4`, and this report's predecessor `804e71da419f284b87f0e4e331aa77d475f2f971`. All four report `ci/circleci: verify = success`.
- Updated `PDSE-CONTRACT-CONSUMER-INVENTORY-20261111.md` to reflect the current `PDSE-UI-SURFACE-CONTRACT@1.2.0` and its five source-backed API journey mappings. The document explicitly distinguishes journey-impact mappings from the still-unreviewed consumer-to-contract prerequisite registry.
- Architecture remains unmapped pending a source-backed owner decision; UI/UX mapping-gap review tasks remain the explicit fallback. The 15 consumer entries remain unreviewed, and consumer-scoped gate migration remains diagnostic-only.
- No local Bun execution, finance mutation, production DB access, migration, payout, merge, or deployment occurred.
- **Next:** build a read-only source-evidence inventory for the 15 consumer workstreams, recording only exact repository paths and contract identifiers found in source; do not promote any consumer to reviewed without explicit owner review.


### PDSE source evidence inventory — 2026-11-12

- Added `scripts/pdse-source-evidence-inventory.mjs` and command `bun run pdse:inventory`. The command emits deterministic read-only JSON to stdout; it does not write repository files.
- Discovery captures exact `contract_id`, `contractId`, `registry_id`, and qualifying schema `$id` values with source-relative path, line/column, byte count, and SHA-256.
- Scan is bounded to known source/documentation roots; it skips symlinks, dependency/build/cache directories, and files over 1 MB, and rejects roots outside the repository.
- Added tests for identifier extraction, line/column evidence, deterministic ordering, ignored paths, root containment, and source immutability.
- CircleCI `ci/circleci: verify` passed for the scanner, test, regex correction, package command registration, documentation, and coordinate implementation commits. The latest assertion update and final report refresh are awaiting their own CI result at this entry's creation.
- The inventory output schema is now committed at `schemas/pdse-source-evidence-inventory.schema.json`. CI passed for the schema and schema-boundary test, and the final documentation commit also reports success. The inventory is evidence discovery only: no automatic consumer-to-contract assignment, approval, requirement promotion, or gate migration. All 15 consumers remain unreviewed; implementation authorization remains false.
- No finance mutation, production database access, migration, payout, merge, or deployment was performed.


### Final CI confirmation — source evidence inventory — 2026-11-12

- `ci/circleci: verify` is confirmed successful for the inventory schema commit `51142ff02aa90df24d46455d8ef631c998ca7ba7`, schema-boundary test commit `5f9406cb90fb5fc352f19374924f577c8ca6b72d`, and documentation commit `67e675ec4f25f87259774c1294cb774acd6fca84`.
- The latest source-evidence test commit `9a0ea4cc9c5b96163f12074403cc37220043530c` and final inventory documentation commits also report success.
- Scanner implementation, command registration, regression tests, output schema, and documentation are present on `docs/parallel-development-engine-20261110`.
- Runtime evidence remains CI-only; no claim is made that the inventory command was run locally against the repository to generate and inspect its full output.


### Explicit consumer marker evidence — 2026-11-12

- Extended the read-only source inventory to capture exact `consumer_id` field sightings limited to the registry's 15 allowed IDs, with source line and column.
- Consumer marker sightings are reported separately from contract identifiers. The scanner does not infer a consumer-to-contract relationship from co-occurrence in the same file.
- Updated the output schema to support evidence-only files, marker counts, and location records while preserving `consumer_assignment: not_performed` and `implementation_authorized: false`.
- Added regression coverage for marker-only files and unknown consumer IDs; all relevant scanner/schema/test commits report CircleCI success. The final documentation update is awaiting CI.
- This improves evidence collection but does not complete review of any of the 15 consumers or authorize consumer-scoped gate migration.


### Consumer marker summary extension — 2026-11-12

- The source inventory now reports a 15-entry `consumer_marker_summary`, with an explicit sighting count for every allowed consumer ID, including zero.
- This summary counts exact `consumer_id` field sightings only. It is not a count of contract dependencies, workstream ownership, or reviewed requirements.
- Updated the inventory JSON Schema and regression tests for the summary. CircleCI verification passed for the scanner, output schema, and summary assertions. The inventory design documentation update is awaiting CI.
- All 15 consumer registry entries remain unreviewed; no mapping or implementation authorization was created by this discovery output.


### Relative module-reference evidence — 2026-11-12

- Extended the read-only inventory to capture static relative imports, re-exports, and type-only imports with source coordinates.
- References are deliberately left unresolved and labeled `relative_specifier_unresolved`; aliases, package exports, runtime loading, and transitive reachability are not inferred.
- Updated the JSON Schema, regression tests, and consumer inventory documentation.
- No consumer-to-contract assignment, authorization, migration, or runtime behavior changed.


### Module-reference output integration correction — 2026-11-12

- Corrected the scanner traversal so files containing only relative import/re-export references are retained in the evidence output.
- Each retained file now includes its `module_references` array, including an empty array where applicable; this matches the JSON Schema contract.
- Tightened regression assertions to verify line coordinates for import, re-export, and type-only import records, and to verify that module-only evidence does not create consumer or contract assignments.
- This correction closes an integration gap between the extraction helper and the inventory output. CI is the verification gate; no local Bun execution is claimed.


### Conservative relative-module resolution — 2026-11-12

- Added deterministic resolution for relative imports/re-exports using exact paths, common source extensions, and conventional index files.
- Resolved edges record repository-relative target paths; unresolved edges remain explicit with null targets.
- Resolution is constrained to repository paths and excludes symlink targets. Aliases, package exports, bundler-specific rules, and runtime reachability remain outside scope.
- Added fixtures covering resolved imports, re-exports, type-only imports, and an unresolved reference. No consumer assignment or implementation authorization is inferred.


### Full inventory CLI execution regression — 2026-11-12

- Added a CI test that invokes the real repository inventory CLI, parses its JSON output, and checks the non-authorizing boundary and complete per-file evidence arrays.
- The test also requires at least one resolved relative module edge in the repository scan, proving that the full CLI path is exercised rather than only the collector helper.
- Output is captured in test memory and is not committed or uploaded as an artifact. The scan remains read-only.
- The CLI regression is awaiting CI; local Bun execution is not claimed.


### Resolver path-safety and full CLI CI evidence — 2026-11-12

- Hardened relative resolution to reject candidates whose real path differs from their lexical repository path, including symlinked parent paths.
- Added a regression fixture requiring a symlink import to remain unresolved.
- The full repository CLI execution regression passed CircleCI at commit `44fec403031d2d0adf22d797138288a441113433`; the later symlink-specific test is awaiting CI.
- The inventory output is validated in CI memory only and is not stored as a repository artifact.


### Module-edge summary counters — 2026-11-12

- Added aggregate counters for all discovered relative module references, successfully resolved targets, and unresolved targets.
- The JSON Schema and regression tests enforce the counters and the arithmetic invariant: total = resolved + unresolved.
- These totals are static source evidence only; they do not establish runtime reachability or approved consumer dependencies.


### Resolver coverage and security hardening — 2026-11-12

- Expanded candidate extensions to modern TypeScript/JavaScript modules and declaration files.
- Canonical-path containment checks now reject targets outside the repository and imports traversing symlink ancestors.
- Regression fixtures cover extensionless `.mts`, `.jsx`, and `.d.ts` resolution, missing modules, direct symlinks, and symlink-directory traversal.
- Resolution remains bounded and does not implement TypeScript path aliases, package exports/main, bundler rules, or runtime-computed imports. This is source evidence, not an authoritative dependency graph.


### Transitive identifier reachability evidence — 2026-11-12

- Added deterministic breadth-first traversal over resolved relative module references.
- Each inventoried file now reports reachable exact identifier candidates with the identifier-bearing file and the source-module chain.
- Cycle protection and sorted traversal keep output stable; unresolved and unsafe edges are excluded from reachability.
- This remains static candidate evidence only. It does not authorize consumer-to-contract mappings or implementation.


### Static import scope clarification — 2026-11-12

- Replaced regex extraction with the installed TypeScript compiler API for static imports, type-only imports, re-exports, and type-level `import("./module").Type` references.
- Executable dynamic `import()` calls and computed/runtime imports remain explicitly excluded; regression coverage confirms they do not enter the static evidence list.
- AST parsing improves syntax fidelity; TypeScript path aliases and full TypeScript/bundler resolution remain unimplemented.

### Reachability traversal boundedness — 2026-11-12

- De-duplicated module targets at enqueue time to bound queue growth across repeated edges and cyclic imports.
- Added a cyclic-import regression fixture while retaining deterministic shortest discovered module-chain evidence.


### Verification ledger — 2026-11-12 (current PDSE source-evidence slice)

**CircleCI verified green**
- Relative-module resolver and modern extension coverage: `e2967ec592acfc63cc1678e2f0d7f180500d9cf6`.
- Repository CLI execution and evidence-shape checks: `37c750386570ca5e3b7ce830fe2b09453e57b463`.
- Static-only import extraction scope and its regression fixture: `d3fc09e353210462ebcc72808beee81c2216935c`.
- Reachability traversal queue de-duplication: `7e7e022dcf15fd1324aefebd147f24da6cd8e84a`.
- Cyclic module reachability fixture: `81a4616cf4e5eb78aa89ecdb41dbf1b4aa67b053`.
- Inventory and master-plan documentation updates: `47804cbe3c0c1d5f2d6369efcf1f4e7f9803308c`, `eb2827433c6a356b286458c3f9ccb3f462795e0f`, and `68f35728f39fb93921e418b092d53430926b0954`.

**Not claimed / remaining**
- No local Bun execution was performed in this session.
- The full inventory JSON is exercised and parsed in CI memory; no generated inventory artifact has been persisted or manually reviewed.
- Consumer-to-contract mappings remain unreviewed and unapproved; no contract freeze or implementation authorization follows from source reachability.
- bare package imports and package exports/main, Vite-only aliases not mirrored in tsconfig, dynamic imports and runtime reachability remain out of scope; TypeScript AST parsing is used for the supported static forms.


### Scan-root symbolic-link hardening — 2026-11-12

- Added component-wise symbolic-link checks for caller-supplied scan roots before directory traversal.
- Added regression coverage for a scan root that is itself a symlink; the scanner rejects it rather than following it.
- Source extraction uses the TypeScript compiler API AST for static imports, exports, and literal import types; executable dynamic imports remain excluded.


### Optional-root regression — 2026-11-12

- Corrected the scan-root symlink guard so missing optional roots remain skippable instead of being misclassified as symbolic links.
- Added regression coverage for absent `schemas`, `migrations`, and `drizzle` roots.


### tsconfig path-alias support — 2026-11-12

- Resolver now loads compiler options from the repository `tsconfig.json` and resolves only explicitly declared `compilerOptions.paths` aliases in addition to relative specifiers.
- Alias targets use TypeScript's resolver and remain subject to repository-root and symlink safety checks.
- Added a regression fixture proving an `@/*` alias produces a reachable identifier candidate. Bare package imports and aliases absent from tsconfig remain outside the evidence set.


### Exact-head verification — 2026-11-12 (path aliases and scan-root safety)

**CircleCI verified green**
- TypeScript `compilerOptions.paths` resolver implementation: `3aab79fd1998fe03ec4275c9adee1c75554f48e6`.
- Alias-resolution regression fixture: `03cfb2fd05b2eb0dcd4f847f83950b2f7722d04e`.
- Alias fixture aligned with Bundler module settings: `5d2d1c5ce31c97e29e1c6858c55d0f113bb3b3ae`.
- Repository CLI test asserts checked-in `@/*` / `@higgsfield-ai/icons/*` aliases resolve: `064f412870382ccafd908070711f69b397cefc87`.
- Inventory scope and master-plan documentation: `748fa197096647bdbb20d7000f25c162aed57b30`, `d7aa1a92caf7a492140730f1608a7305623e1073`, and `715daf4c6e39ac9930c7f98c4bd9997a61364338`.

**Current limits**
- Alias resolution is based only on declared `tsconfig.json` `compilerOptions.paths`; it does not infer Vite-only aliases or bare package dependencies.
- Local Bun execution was not performed. CI runs the repository test workflow; no claim is made that the inventory artifact was manually exported or independently reviewed.
- Consumer-to-contract assignments remain unreviewed and unauthorized.


### Inventory counter contract — 2026-11-12

The CLI integration test continues to verify complete evidence-record shape and consistent module-reference totals. Exact count behavior is also covered by the focused synthetic fixture (identifier and consumer-marker totals, including zero-sighting consumer summaries). A redundant second pass over the full repository output was removed to keep the integration test focused.

**CircleCI:** the current test cleanup commit `99f85eee54083cf2cddcc4ef3778fd3e843c8b1f` passed `ci/circleci: verify`. The repository CLI alias coverage remains green at `064f412870382ccafd908070711f69b397cefc87`.


### Alias and serialized-path safety regression — 2026-11-12

- Added an alias-through-symlink fixture; TypeScript alias resolution refuses the target.
- Tightened the JSON Schema so module target paths, identifier source paths, and module-chain entries cannot be absolute or contain parent-directory traversal segments.
- CircleCI passed the alias-symlink test, path-schema constraints, and reference-shape assertions: `3be548571741fc82ee7195f429cf38485b2dcb0f`, `046683f04c7fae46abf2a8ad7d7536ceea905b6a`, and `dcee08c49f8c2a34c98382d9d8ed4fdc794944f3`.


### Workspace package coverage — 2026-11-12

- Added the repository's `packages` workspace tree to default inventory roots, based on the root package manifest's `packages/*` workspace declaration.
- CLI integration coverage asserts the workspace root is included; absent workspace roots remain safely skippable.


### Module-edge kind classification — 2026-11-12

- Bumped the source-evidence payload and schema to `1.1.0` for an explicit module-edge `kind` field.
- Classified ordinary imports, type-only imports, re-exports, type-only re-exports, and type-level `import(...).Type` references separately.
- Regression coverage verifies classification and deterministic ordering. CircleCI passed implementation `01b84cc24df0a9d3c2fb95f627155c15a6fd15c0`, schema `b2652958e2e4bfb9ea912f685e2dcc6d5a8639f7`, version `49ed168f83fed7d6fefcbdd75694733c8a66edc1`, tests `73749497ae2038eec83145c0cf9fad202f354fc0`, and kind coverage `4fa5864e975e44e58c4214932f40cf0ec25cb3a5`. Final deterministic-sort commit is awaiting CI.


### Module parser input and declaration coverage — 2026-11-12

- Restricted AST import parsing to TypeScript/JavaScript source extensions; Markdown, SQL, and JSON files remain eligible for identifier evidence but cannot emit module edges.
- Added resolver support and regression coverage for `.d.mts` and `.d.cts` declaration modules.
- CircleCI verified green for source-extension restriction `907f90bde038373df4d92020847261d510632cdd`, documentation/SQL negative fixture `4a9d4d1d8387b2b8e1263e7ad8974e167d2600c4`, declaration resolver `ccb84f653ca4deee284f0f1450aa20ec111d22bb`, and declaration tests `75b2e21e7e1958985ee63bc2d6d07066c2482a81`.


### Inventory schema 1.2.0 and path-pattern correction — 2026-11-12

- Corrected JSON Schema path patterns so runtime regex evaluation rejects absolute paths and parent-directory traversal segments; regression tests now execute each pattern against valid and invalid examples.
- Bumped inventory schema and payload to `1.2.0` to add the `import_equals` module-reference kind.
- Added AST classification for TypeScript external-module import assignments and inline all-type named imports.
- CircleCI passed schema correction `d5c7be21406bf1e7d3062fe6028afae9f610e5e8`, executable path-pattern assertions `ba68412900d4a3d15264fd9641142495c8b6ceee`, import parser `4fe048761f13843dc3dc1c7bb991410389207fc3`, schema version `21d256304ddcc4ce5f934d4e51de3ceb3f78f97d`, and import-kind fixture `e257362fbe02b4e696e63a87e78db2b457c43c17`. The fixture newline correction `b3dd44567c23f92ced6937605ce46d22d0a30fee` is awaiting CI.


### Local workspace package export resolution — 2026-11-12

- Added TypeScript resolution mappings from direct string `exports` entries in local `packages/*/package.json` manifests, covering package roots, named subpaths, and single-wildcard subpaths.
- The resolver skips symlinked package directories/manifests and rejects export targets that escape their package directory.
- Synthetic coverage verifies root/subpath/wildcard exports and an attempted parent traversal target.
- CircleCI passed workspace resolver implementation `e82c241b18b4a2f74a4e4ad76461d5c25f579b4f`, no-tsconfig fallback `f8d2342b788f4c61a3773fd2a1d029325b1b2439`, workspace test `174f224309a148ebbffdb603b575260aebbc8b1a`, and newline fixture correction `d6f713e9263843f86a4edbd57e58b53cc51ad4d8`. Package-export traversal rejection test `50c2a13e24ad7f710ec9643a61081f70a2fa6969` is awaiting CI.


### Workspace resolver repository-level verification — 2026-11-12

- Added full-repository CLI assertions for actual `@higgsfield/fnf/media` and `@higgsfield/quanta/avatar` imports; both must resolve to workspace source paths.
- CircleCI passed the repository-level assertions: `1611d143bfb6a1d8fff0aefdce01ce2ea1506e80`.
- Workspace export path traversal rejection test passed: `50c2a13e24ad7f710ec9643a61081f70a2fa6969`.
- Current implementation covers direct string export targets only. Conditional export objects, external package imports, and Vite-only runtime resolution remain outside scope.


### TypeScript resolver and scan-root normalization — 2026-11-12

- Replaced hand-maintained relative extension/index probing with `ts.resolveModuleName`, retaining repository-root, realpath, and symlink checks. This aligns candidate resolution with the repository's TypeScript module-resolution semantics.
- Enabled JavaScript module resolution for inventory evidence and preserved symlink paths for safety checks.
- Deduplicated repeated and overlapping caller-supplied scan roots and added a regression test to prevent duplicate file/hash/evidence records.
- CircleCI passed the TypeScript resolver refactor `75635fdc6a72f4fa3de8552126c7953e7513008b` and scan-root deduplication implementation `fd47dc5bc8ce08d68ee65c89faaaa3e59c0f654a`. Overlapping-root regression `51a40f4a4d0e1c5aaab00b98557f2e0b7765255f` is awaiting CI.


### External and built-in module evidence — schema 1.3.0

- Expanded static module extraction to retain bare external package specifiers and Node built-ins rather than silently dropping them.
- Added distinct resolution states for unresolved tsconfig aliases, runtime aliases, external packages, and built-in modules; all non-file references retain `target_path: null`.
- Added separate external and builtin aggregate counters; unresolved count now counts only statuses ending in `_unresolved`, so built-ins are not misreported as unresolved.
- Bumped payload/schema to `1.3.0`. CircleCI passed extractor `5c28f0ae1aa2080c779b0f44eff428848632d299`, schema `392a852a3f3da703c6d87a2e11ab2965702d2609`, and alias-state correction `7aeeaf047ff55af8435656c8747a299a72c9d03c`. The new external/builtin fixture `7ea749f7db4fb52122719763ad3a04a4a560b664` is awaiting CI.


**CI follow-up:** external/builtin module fixture passed at `7ea749f7db4fb52122719763ad3a04a4a560b664`; configured-alias symlink fixture updated to the explicit `path_alias_unresolved` state and passed at `aa4d2f22e5c0b8d9c2064bc01622d57f32235b4b`.

### CommonJS require evidence — schema 1.4.0

- Added literal one-argument `require("specifier")` extraction as `require_call`, including local relative modules, external packages, and Node built-ins.
- Dynamic `import()` remains excluded; non-literal `require(variable)` is not inferred.
- Bumped inventory payload/schema to `1.4.0`. CircleCI passed extractor `68b1c9c99ac4396214bd6bc719c6ad7a0e6496a6` and schema `90e9634a9e2762cb534a8d4a42ba9e6232e5c87b`. The combined require/external/builtin fixture `202023fc105c1cc33cc70f62e2ee86c3a405d78d` is awaiting CI.


### Static module edge coverage — inventory 1.5.0

- Added literal dynamic import detection, including import calls with attributes; nonliteral dynamic import expressions remain excluded.
- Extended CommonJS evidence to both direct `require()` and `module.require()` calls.
- Added regression coverage for dynamic imports, import attributes, nonliteral expressions, and both CommonJS call forms.
- CircleCI passed the literal dynamic-import parser and schema contract: `0be233f30a9b058f4078f011dc2eef0ec2e7bbf2`, `95ac421655940a6fe264cde7f0fd3cdeb846ee29`, `2397793dcdfbf1fdeccebeeee57ed5461a6021d7`, `45ec127aa59b4653c03928787d79cbaceea799bc`, and `cd32ed8b17e0e51c514bfc21503d216932d39c0e`. CommonJS visitor/test corrections and final schema description update are awaiting exact-head CI.


### Module-reference kind summary — 2026-11-12

- Bumped the inventory contract to `1.6.0` and added a deterministic eight-kind summary, including zero-count kinds.
- Added schema and CLI integration assertions proving the kind counters sum exactly to `module_references_found` and retain a stable kind order.
- CircleCI passed scanner implementation `8856af729ab5276dd21e0cb251f5e4b3d1f57589`, schema `86e5c13c33a8e37ebfcbe2eb05eb26af08e25af4`, and regression/CLI assertions `7020e02acb22221595d68360160d0c3cc3d70a87`.


### Reachability semantics clarification — 2026-11-12

- Documented that transitive identifier reachability stores one deterministic shortest discovered module chain per reachable evidence-bearing file, rather than enumerating every possible route.
- Schema uniqueness and representative-chain semantics are regression-tested. CircleCI passed schema clarification `5af87b149185fac8a56f1696e5a38af2880a7218` and test `ac2e80fe0de060920f92201c40dd0b1ed586e79d`.


### Reachable identifier summary — 2026-11-12

- Bumped the inventory contract to `1.7.0` with top-level counts for reachable identifier candidates and files containing at least one candidate.
- Added schema and repository CLI assertions that both counters reconcile exactly with per-file evidence arrays.
- CircleCI passed scanner implementation `4aa66ed7ccabef97067fb3d1c9054e22402aad0c`, schema `0dbbb43af7ebd1816ae07e1dfeb8ebd0bb3ac8b5`, and CLI regression tests `c327f0f0e2c589844aa5d45f84b2c50e108c8d34`.


### Config-file boundary hardening — 2026-11-12

- Added a pre-read symlink guard for root `tsconfig.json`; external config files cannot be pulled into resolver setup through a symlinked repository entry.
- Added regression coverage for a symlink pointing to a config file outside the repository.
- CircleCI passed scanner guard `e6d95331795dd0ca8aea3cf31c649921e9b743a5` and regression test `db269297eb4bff17d571d720dcba5e5f8575d6bc`.


### Module-resolution summary — 2026-11-12

- Bumped the source-evidence contract to `1.8.0` and added a six-outcome resolution summary, including zero-count outcomes.
- Added schema and CLI assertions that all resolution outcomes appear in deterministic order and their counts sum to the total module-reference count.
- CircleCI passed scanner implementation `1a7fa96c78b29e063a3b7e59da7c3bb1d2b2d302`, schema `3915b4a69919cd68057669fee9aeced80e3ec1d9`, and regression tests `cfa86967b2f002904f71f05819354cb9b4bc1da6`.


### Scan-root canonicalization — 2026-11-12

- Canonicalized scan roots, collapsed equivalent paths and descendant roots, and retained deterministic ordering.
- Prevented explicit scan-root arguments from bypassing excluded-directory policy (including `node_modules`).
- CircleCI passed implementation `3a178f45a55d2b2dcbb840ef399b5fc5191952a2` and regression coverage `380b7ae7059afb1fab88524ce00257c8b9bfd057`.

## 2026-11-12 — PDSE consumer resolver strict-record boundary

- **Active branch:** `docs/parallel-development-engine-20261110`
- **Resolver change:** commit `6617d08127769b1f10b274afc5786a845e528222`; CircleCI `ci/circleci: verify` passed.
- **Regression tests:** commit `6db9f89396396c1cc43454d003e6ce7c4b07483f`; CircleCI was pending when this snapshot was written. Do not count these tests as CI-verified until the run completes.
- **Inventory documentation:** commit `25fc0479878e204b138d8b2642d22836f68e1d14`; CI status not yet checked at snapshot time.
- **Scope:** runtime validation now rejects undeclared keys on the registry root, selected consumer record, and prerequisite record. Unrelated consumer entries remain isolated in the single-consumer resolver; the migration-parity evaluator continues to enforce whole-registry inventory integrity.
- **Safety:** no consumer mapping was approved, no contract prerequisite was inferred, `implementation_authorized` remains false, and no migration, payout, production write, merge, or deployment was performed.
- **Completion reporting:** overall SWENETR percentage remains **Baseline pending audit**; this narrow PDSE change is not a defensible basis for a project-wide completion percentage.
- **Next:** poll the exact CI run for the regression-test commit, then continue targeted resolver/analyzer regression review.

### CI status correction — 2026-11-12

The daily-report documentation commit `24eeb7e93dae9ee0880e34f498ad7b837fd10b76` subsequently completed with **CircleCI failure**, not success. The connector exposes only the failed status and job URL; the failure log is not available in this session, so its cause is unclassified. The preceding resolver implementation, resolver regression-test, and consumer-inventory documentation commits each have observed CircleCI success. Do not infer that the daily-report commit failure invalidates those earlier green commits, and do not label the overall branch green.

## 2026-11-12 — impact evidence realpath containment

- **Implementation:** impact analyzer now canonicalizes referenced evidence files with filesystem real paths and rejects symlink targets outside the repository root.
- **Regression:** added a temporary-directory symlink escape test plus an in-root positive control.
- **CI evidence:** `3a8a49403634b02d236007333829a579a5605044`, `eec0b9acf604be1d0e024551c94192bca8578650`, and `9a992bdabf7e4a054d1a9f14b60c88ca66d8b44e` each returned CircleCI `success`.
- **Documentation:** source reconciliation blueprint updated in `b3a9ac7145af72f6448fa3f7e2c45e74aab30060`; its CI state was not yet checked when recorded.
- **Limit:** this guards resolved evidence paths; it is not a claim of complete filesystem sandboxing or race-free access.
- **Authorization:** analyzer remains read-only; consumer mappings remain unreviewed; no implementation, migration, financial mutation, merge, or deployment was authorized.


## 2026-11-12 — change-manifest timestamp schema parity

- **Finding:** the manifest schema declares RFC 3339 date-time values, while the runtime validator imposed an additional ISO-8601 offset ceiling of 14:00. RFC 3339 numeric offsets permit hour values through 23 and minute values through 59; this created a schema/runtime acceptance mismatch.
- **Correction:** runtime offset validation now accepts offsets through 23:59 and continues rejecting out-of-range hour/minute values.
- **Regression coverage:** valid +23:59 and -23:59 timestamps are checked across created_at and approval.approved_at; invalid +24:00 and +23:60 values are rejected.
- **Commits:** implementation cf1d759c72647e217e67e11ef5d26d338765912e; tests 3670d143e47bbf87324915c19fcef0c1f7f956a1.
- **Verification:** CircleCI status for these two new commits has not yet been checked; no local Bun execution was performed. Do not mark the regression verified until exact-head CI completes.
- **Scope:** no change to approval semantics, sensitive-action gates, execution authorization, financial behavior, or production data. The analyzer remains read-only.


### CI status correction — 2026-11-12 (timestamp-parity documentation)

The documentation-only blueprint commit 558d64e12ab7318b4bf402653b50f37a72f58160 returned CircleCI failure. Its diff contains only the ten-line timestamp-parity note; the CircleCI job details were not accessible in this session, so the failure cause is unclassified. The separate daily-report documentation commit ac8d66652671fbd6444143dd09f438a32bf45119 subsequently returned CircleCI success. The runtime and test commits cf1d759c72647e217e67e11ef5d26d338765912e and 3670d143e47bbf87324915c19fcef0c1f7f956a1 each returned CircleCI success. Do not treat the failed documentation check as a code-test failure, and do not infer an overall branch-green state from the individual successful commits.


## 2026-11-12 — impact analyzer input and evidence boundary follow-up

- **Configuration/engine reads:** impact analyzer now resolves the consumer registry, UI surface contract, and every engine file through the same canonical repository-containment check used for affected source evidence.
- **Regression coverage:** existing symlink escape test remains; additional assertions reject both absolute external paths and relative traversal paths while preserving an in-root positive control.
- **Timestamp parity:** runtime now accepts RFC 3339 offsets through 23:59 and lowercase t/z separators. Existing tests that encoded the former 14-hour restriction were corrected to the RFC 3339 range; invalid +24:00 and +23:60 remain rejected.
- **Verified CircleCI:** configuration/engine containment implementation 6c8da665c8582277986e0e35b6279e9ef92113a0; cleanup 932b70987d81112734d4104e9f5862002f77a5e7; lowercase timestamp implementation fceda06f71a4f83b5352427f01d57b90601b3377; lowercase timestamp tests a223ba255f2df38746f512cc6ca91469d5b31d8e.
- **Pending exact-head CI:** absolute/traversal path regression 48eb35003d52c25493e7601c9c7dd47e98892dbd; final RFC 3339 legacy-case alignment 60af20863015bd382445cb33a297e7991facd3a1. No local Bun execution was performed.
- **Safety:** analyzer remains read-only, execution_authorized and write_operations remain false, and no financial, migration, merge, deployment, or production action was performed.


## 2026-11-12 — correction after source-level reinspection

A subsequent direct source inspection found that the lowercase RFC 3339 regex edit had an incorrectly placed closing delimiter. This is a source defect regardless of the previously reported CI status on the earlier commits. The regex delimiter is corrected in commit 96ce839dae548bcd09356e3cba240e17639b7508. Exact-head CircleCI was pending at the time of this note; therefore the correction is not yet marked verified. Earlier CI-success statuses are retained as raw status observations, but are not treated as proof that the malformed source was valid. Local Bun tests were not run.


## 2026-11-12 — consumer registry timestamp parity

The consumer resolver had a second independent mismatch with the RFC 3339 date-time format: it accepted only uppercase T/Z and restricted offsets to 14:00, while the consumer-map schema declares date-time format. The resolver now accepts case-insensitive T/Z and numeric offsets through 23:59, while rejecting invalid hour/minute bounds and impossible calendar dates.

- Resolver implementation: 316267213b1dd527118f718ee7740cd56de7d27e — CircleCI success.
- Regression tests: b64f3fc8ba4f05c1c67e6a25969e074803502bb8 — CircleCI success on subsequent status poll (an earlier poll had reported failure; latest observed status is success).
- Coverage includes +14:01, +23:59, -23:59, lowercase t/z, +24:00, +23:60, timezone omission, invalid calendar date and invalid clock hour.
- This changes validation parity only. Consumer records remain unreviewed; no consumer-to-contract mappings were invented, and implementation authorization remains false.


### Verification follow-up — 2026-11-12

The corrected impact-analyzer regex commit 96ce839dae548bcd09356e3cba240e17639b7508 is now CircleCI-successful. Consumer resolver timestamp implementation 316267213b1dd527118f718ee7740cd56de7d27e and its expanded regression test commit b64f3fc8ba4f05c1c67e6a25969e074803502bb8 are also CircleCI-successful. The earlier pending status for the consumer test commit changed to success on a subsequent poll. The daily-report commit e94bf2fc77f928e9490d18b24de0edd89c6533cc also now reports CircleCI success. No local Bun run was performed.


### Documentation CI exception — 2026-11-12

The blueprint-only update 43f0006c38a9fc59de515e145705a3b8f88b3b7a returned CircleCI failure. Its diff is limited to the nine-line consumer timestamp-parity note; the job details were not accessible, so the failure cause remains unknown. This is recorded as a documentation-check failure, not as evidence that the resolver implementation or its regression tests failed. The implementation and test commits listed above independently report CircleCI success.



### Consumer timestamp capture correction — 2026-11-12

A deeper source-to-test review found that the consumer resolver's timestamp regex retained an outer timezone capture and a sign capture, while its destructuring skipped one capture too many. As a result, the numeric offset minute was assigned as the offset hour and the minute became undefined; valid numeric-offset review timestamps were rejected despite the existing regression cases. The resolver now uses non-capturing timezone/sign syntax and captures only the numeric offset hour and minute.

- Fix: 36742f97e70ccd227bf0c5b0fb3eafa9169d8734 — exact commit reports CircleCI verify success.
- Targeted Node runtime probe passed for +05:30, -04:00, +23:59, -23:59, lowercase t/z, and rejected +24:00, +23:60, impossible calendar date, and missing timezone.
- The earlier green status on the test-only commit b64f3fc8ba4f05c1c67e6a25969e074803502bb8 did not reconcile with the source behavior observed during this review. The reason is not established; do not treat that earlier status alone as proof that those numeric-offset assertions executed against the defective source.
- Full local Bun suite was not run. Consumer mappings remain unreviewed and no implementation authorization was granted.



### Consumer-gate migration evaluator hardening — 2026-11-12

Source review found a vacuous-parity edge case: an empty parity scope and an empty legacy blocked set could previously compare equal and return `parity_confirmed`. The evaluator now rejects an empty parity scope. A second validation hardening rejects whitespace-padded required consumer IDs and legacy blocked IDs so identifier normalization cannot be silently assumed.

- Empty parity-scope guard: implementation `ea8949e20bc417e0196b99eed9a91426dd62224a` and regression test `a4e4fe969ff0971ed8f7cdc2df047a7cc00adb4a`; both exact commits report CircleCI verify success.
- Canonical identifier guard: implementation `2084a38a4f99c7860df743c550546d2c5e2877a2` and regression test `773646c895720c8bb1a329735196d4f7eeacd9d8`; both exact commits report CircleCI verify success. The test commit had an earlier transient failure/pending observation before the latest status poll reported success.
- These are evaluator input-validation safeguards only. The checked-in 15-consumer registry remains `inventory_pending` with all entries `unreviewed`; no contract mappings were created and implementation authorization remains false.
- The legacy global contract gate remains authoritative. No merge, migration, deployment, or production write was performed.



### Manifest RFC 3339 boundary regression coverage — 2026-11-12

Expanded `tests/pdse-impact-analyzer.test.ts` to pin the manifest validator's timestamp behavior at RFC 3339 offset boundaries: accepts +23:59 and -23:59, accepts lowercase `t/z` UTC designators for both `created_at` and `approval.approved_at`, and rejects ±24:00 and ±23:60. Existing leap-day, invalid-calendar-date, invalid-clock, and ordinary offset assertions remain.

- Regression-test commit: 087c2d8af2e33e3b4c6935cbe044cc1cd62da78e — CircleCI `verify` success.
- This was a test-coverage expansion; no manifest policy, schema, gate behavior, or authorization rule changed.
- Full local Bun suite remains unrun. CI status is the available automated evidence for this commit.
- The consumer registry remains inventory_pending with all 15 consumers unreviewed; consumer migration remains diagnostic-only and implementation authorization remains false.


### PDSE contract-version fingerprint regression — 2026-11-12

- **Review finding:** change-manifest contract entries are pinned by exact contract ID and semantic version in the consumer resolver; a different observed version does not satisfy a consumer's required version. The impact fingerprint includes the canonical manifest hash, so changing a declared contract version changes the fingerprint.
- **Regression test:** added paired ORDER-API@1.0.0 and ORDER-API@2.0.0 plans and asserted that both manifest SHA-256 and impact fingerprint differ. The frozen state does not authorize execution; execution_authorized and write_operations remain false.
- **Commit:** [dcb2e1e3bf44c655685cdea7ac2b8b6bbc6b815b](https://github.com/ismaileltahawy2/SWENETR/commit/dcb2e1e3bf44c655685cdea7ac2b8b6bbc6b815b) — CircleCI ci/circleci: verify subsequently reported success for this exact commit.
- **Related CI follow-up:** consumer prerequisite duplicate-ID regression a56405627dee3977185273a9033d14435693ef9e also subsequently reported CircleCI success.
- **Limits:** this is version/fingerprint regression coverage, not a historical-plan database, automatic invalidation service, or complete JSON Schema validation. Local Bun suite was not run.
- **Authorization:** no consumer mapping was approved; the registry remains inventory_pending; no implementation, migration, financial mutation, merge, or deployment was authorized.


### Consumer-to-contract evidence boundary audit — 2026-11-12

- Re-read the checked-in consumer map, JSON Schema, consumer resolver, migration evaluator, source-evidence inventory, and impact analyzer.
- The registry remains intentionally `inventory_pending`; all 15 consumers are `unreviewed` with empty prerequisite lists. No consumer-contract relationship can be inferred from that empty inventory.
- Source inventory identifiers and reachable module-chain candidates are discovery evidence only. They are not semantic proof that a consumer depends on a contract, and must not be copied into `required_contracts` without a human-reviewed source and exact version.
- The impact analyzer's current `observedContractEvidence` is assembled from the change manifest's declared contract records plus the UI surface contract. It is not an independent scan of canonical contract definitions. Accordingly, a consumer diagnostic marked `clear_for_independent_review` means only that the declared prerequisites matched the supplied manifest evidence; it does not establish repository-wide contract existence or authorize implementation.
- The existing warnings and gates preserve this distinction: consumer diagnostics remain diagnostic-only, the legacy global contract gate remains authoritative, and both `execution_authorized` and `write_operations` remain false. No runtime defect was confirmed in this audit, so no speculative mapping or code change was made.
- **Verification:** the preceding daily-report update `e4a9adde6f973da972d8755ebcac1869a3ea279b` now reports CircleCI `ci/circleci: verify` success. This new audit note is documentation-only and awaits its own exact-commit CI result.


### UI route inventory and source-to-contract regression — 2026-11-12

- Audited the file-based route directory against `schemas/pdse-ui-surface-contract.json`. The route source inventory contained 12 files, while the prior contract represented only selected UI surfaces and did not classify every route.
- Added contract version `1.3.0` with an explicit 12-entry `route_inventory`, distinguishing user-facing UI routes, the legacy `/app` redirect to `/dashboard`, the root shell, and the `robots.txt` / `sitemap.xml` machine endpoints. The existing six UI surfaces remain separately mapped to their source files and journeys.
- Added regression coverage that compares the inventory against the actual route-directory file set, rejects duplicate route/path entries, checks each declared route source, and ensures each UI route points to its corresponding surface. This prevents new file-based routes from silently remaining outside the contract.
- Review finding: `src/routes/developer.tsx` exists and declares `/developer`, but the checked-in generated `src/routeTree.gen.ts` snapshot did not list it. `typecheck` and `build` run `tsr generate` before compilation; the generated file is not manually edited. The route inventory now preserves the source-level route and owner dashboard surface, while generated-tree freshness remains governed by the TanStack generation step.
- The first CI attempt for the inventory regression failed; the test was corrected for the contract version and route-extension matcher, then the corrected commit `1175ef2108fe97b90df998aadd8b4eb6866432a4` reported CircleCI success. A follow-up assertion that verifies the declared `createFileRoute(...)` path was added in `e10818189ab5631c66698aa251f45a8724a0e1c8`; its CI status is pending at the time of this report.
- No business behavior, route implementation, finance logic, consumer mapping, or execution authorization changed. No merge or deployment occurred. Local Bun tests were not run.



### UI journey navigation and server-side role boundary audit — 2026-11-12

- Reviewed all nine journey definitions in `PDSE-UI-SURFACE-CONTRACT@1.3.0` against their declared source files, storefront navigation, merchant workspace section links, login role selection, public-information navigation, and the server functions invoked by protected surfaces.
- Confirmed the storefront exposes customer and merchant login entry points, the four public-information pages are linked in the storefront footer and shared public-page footer, and the merchant dashboard exposes its twelve in-page workspace sections. The dashboard redirects unauthenticated users to login and non-merchant users to the public storefront; these client redirects are treated only as navigation behavior, not as an authorization boundary.
- Server-side evidence: merchant dashboard data is filtered by the authenticated merchant ID; merchant order/product mutations check the authenticated role and bind records to the actor's merchant ID. The owner ledger read and owner policy write independently require the authenticated actor to match the configured `SWENETR_OWNER_USER_ID` through the fail-closed `canReadBudgetSurplus` helper. Missing owner configuration denies access.
- Added `tests/pdse-ui-journey-navigation.test.ts` to pin the nine journey/source inventory, public and role entry links, merchant section navigation, redirect behavior, merchant server-side ownership checks, and owner-only fail-closed access checks.
- Test commit: `8e53d92b74a1e4a3890d19c8fdd7eebc2904db1d`. At report preparation, its exact CircleCI `verify` status was pending; do not treat the new regression suite as passed until a later exact-commit poll reports success.
- Scope limits: this is static source-contract regression coverage, not browser-level end-to-end testing, a live session/role penetration test, or a proof that every API function in the repository is correctly authorized. No route behavior, role policy, finance logic, consumer mapping, or production configuration was changed. Local Bun tests were not run; no merge or deployment occurred.


### Login-role contract drift correction — 2026-11-12

- The journey review found a concrete source-to-contract mismatch: the login surface contract listed `person`, `customer`, and `merchant`, while the actual registration validator and login role selector support `customer`, `merchant`, and `supplier`. The supplier role was therefore omitted from the UI surface role inventory, and `person` was not an account role in the current server type.
- Corrected `PDSE-UI-SURFACE-CONTRACT` from `1.3.0` to `1.4.0`, aligned the login surface roles and evidence with the registration/server implementation, and updated the existing version-pinned regression assertions.
- Added an explicit regression assertion that the login contract role set is exactly customer, merchant, and supplier.
- Changes: contract commit `244c52e9fa3bd3abe783b12c0720925e1d7f3b13`; version assertion update `a67c0392fb74207c6c3f2c80611ab29379c9fcd5`; login-role regression update `58c2ab7451e1fe8e972cb47487cfe25a57983383`.
- The navigation/authorization regression commit `8e53d92b74a1e4a3890d19c8fdd7eebc2904db1d` independently reports CircleCI `verify` success. The contract correction and its updated tests are newer commits and await their own CI result.
- This is a contract inventory correction only. It does not add a supplier dashboard, grant supplier access to merchant controls, or change login/registration behavior. Suppliers continue to land on the public storefront after authentication; merchant dashboard access remains merchant-only and owner ledger access remains separately owner-bound.


### Supplier registration journey correction — 2026-11-12

- A deeper review of the actual storefront feature cards found that the supplier card's “Join as a supplier” CTA incorrectly linked to the generic `#merchant` section. The section's registration entry did not preserve a supplier role, so the user could arrive at the default merchant registration state instead of supplier registration.
- Corrected the supplier CTA to `/login?role=supplier`, matching the login route's validated role query and supplier radio selection.
- Added a regression assertion to `tests/pdse-ui-journey-navigation.test.ts` that the storefront exposes the supplier-specific registration URL. The exact test commit is `21cc5a506dc55129e79fdfec9fd9959dc51e3207`; CircleCI was pending at the time of this report entry and must be polled before claiming it passed.
- This is a narrow navigation correction. It does not create supplier-specific operational tools or grant merchant dashboard permissions to suppliers.


### Owner-surface authorization identity correction — 2026-11-12

- The source audit confirmed that the application account role union is customer/merchant/supplier. Owner ledger access is not granted by a generic `developer` role: it requires an authenticated user whose ID exactly matches `SWENETR_OWNER_USER_ID`, and missing configuration fails closed. Canonical-product identity review is a separate privileged action requiring the authenticated ID to match `SWENETR_ADMIN_USER_ID`.
- Corrected `PDSE-UI-SURFACE-CONTRACT` to version `1.5.0`; the owner accounting surface is now explicitly labelled “Owner-only accounting controls”, with the evidence describing the configured owner-ID binding and the role marker `configured_owner`. This avoids implying that a generic developer account role exists or can access owner accounting.
- Extended the journey regression test to pin the configured-owner surface marker and separately assert the admin-ID boundary for canonical identity review.
- Contract commit: `c925ad1f9b4543afe49305c2f0adab4757fd1a28`; regression update: `fac42e9d20c0e9f301643ada13971365d2412428`. CI for these latest commits is pending at report preparation; poll the exact commits before marking them successful.
- The supplier CTA correction remains separately covered by commit `21cc5a506dc55129e79fdfec9fd9959dc51e3207`, whose CircleCI `verify` status reported success. No owner/admin authorization logic was changed.


### Contract-version assertion follow-up — 2026-11-12

- The first CI run after the owner-surface contract bump reported failure on regression commit `fac42e9d20c0e9f301643ada13971365d2412428`. Source review found two remaining assertions in `tests/pdse-impact-analyzer.test.ts` still pinned to `1.4.0`; the contract had already advanced to `1.5.0`.
- Updated both stale assertions to `1.5.0` in `d40e0cd5ed44ec055646e63f15780628e2f26a3a`. This is the identified source-level mismatch behind the version bump regression; the corrected commit still requires its own CI result before the suite is considered green.


- Extended the authentication regression one step further to compare the login surface's customer/merchant/supplier role set with the server-side `registerAccount` Zod enum and `UserRole` union. This guards against future UI/API role drift; commit `035bc5af1fa89c99546aeb6fad4a32a176652b9f` awaits exact-commit CI.

### Full commerce server-function authorization inventory — 2026-11-12

- Enumerated all 27 exported `createServerFn` handlers in `src/lib/api/commerce.functions.ts` and traced their entry authorization, role checks, actor-scoped SQL predicates, and public/private data boundaries.
- Confirmed merchant product creation, replenishment, deletion, dashboard reads, order transitions, reporting conversions, and stockout referral mutations require an authenticated merchant; product/order/referral operations bind records or route ownership to the authenticated actor. Order fulfillment transitions from accepted state and binds the order to the actor's merchant ID; commission allocation, order transition, route evidence, and conservation guards are written as one guarded batch with readback/recovery handling.
- Confirmed the canonical-product review endpoint separately requires an authenticated actor matching configured `SWENETR_ADMIN_USER_ID`; owner Budget Surplus reads and project-share policy writes require the configured owner identity through the fail-closed owner access helper. TAHAWY aggregation reads/choices are account-scoped; notification reads and acknowledgements are scoped to the authenticated user.
- Classified account registration/login/logout/session lookup, public product/merchant listings, public stockout route options, public contact/suggestion submission, and aggregate public counters as intentionally public or session-oriented entry points. Public message submission has an IP rate limit; registration/login also have rate limits. These classifications are source-review conclusions, not penetration-test results.
- No confirmed authorization defect was established in this pass; no permission, financial rule, or runtime code was changed. This does not prove absence of vulnerabilities, validate every database constraint, or replace authenticated D1/browser end-to-end testing.
- Exact CI follow-up: role-parity regression commit `035bc5af1fa89c99546aeb6fad4a32a176652b9f` and report commit `69322decc1fb1b0bfa090e58174cf1ae3d0ede07` both now report CircleCI `ci/circleci: verify` **success**. Branch comparison against baseline `5e4bc94b53bfe376f3fb6f6f86f24b5a7b4066a7`: 36 commits ahead, 0 behind.
- Local Bun tests were not run. No merge, deployment, production write, or financial settlement was performed.

### Commission policy admission and commerce migration-chain audit — 2026-11-12

- Inspected the migration inventory through `0180_referral_tree_reward_payout_disabled.sql`, the current commission helper, policy-admission tests, stockout route migration tests, order idempotency/concurrency tests, referral settlement SQLite tests, and the read-only retroactive commission analyzer.
- **New-allocation policy gate confirmed:** migration `0151` snapshots the gross-sale rate/version and validates fee arithmetic; migration `0171` rejects every new allocation unless it uses 250 basis points, `commission-rate-v2-250bp`, and `commission-split-v2-50-20-20-10`. Dedicated tests cover historical 1% row preservation, rejection of new legacy/mixed/omitted policy versions, and acceptance of the current policy. Historical allocation facts remain immutable; the 1% helper is explicitly deprecated compatibility code, not the current new-order path.
- **Retroactive policy gap remains:** `retroactive-commission-readonly.ts` computes a 250bp/four-component comparison for fully evidenced historical rows, but its report hard-codes `financialActionAuthorized: false` and labels differences as raw minor units that are not payable, collectible, or a balance. This is a diagnostic population scan only. It does not create compensating ledger entries or collect/pay any historical difference. Preserve original order/allocation snapshots; any approved retroactive adjustment must be a separately auditable compensating workflow, not an overwrite of historical facts.
- **Stockout and order controls evidenced:** route migration tests cover durable restock epoch snapshots, notification pair/recipient checks, route commit sentinels, and route status guards. Migration `0174` caps horizontal entitlements at three per merchant/canonical product/restock epoch and ties them to exact route/order fulfillment evidence; `0178` blocks settlement commit when required entitlement evidence is absent. Migration `0155` excludes terminal executor merchants from horizontal beneficiaries. Order tests cover conditional final-unit claims, idempotent fulfillment, one-time stock restoration, cancellation/fulfillment mutual exclusion, and rollback on ledger/event failures.
- **Referral settlement safety:** SQLite tests cover atomic reserve reclassification, same-key replay, concurrent settlement attempts, lost acknowledgements, rollback on reward/audit insert failure, merchant-only vertical ancestry, and conservation. Migration `0180` keeps referral-tree payout transitions disabled pending proof and reconciliation controls. These are checked-in test/source evidence; this review did not execute Bun locally or independently run D1/browser end-to-end tests.
- **No runtime change made:** no confirmed defect was established in the inspected migration/test contracts. The material remaining work is the separately authorized retroactive compensation design/approval and execution-grade end-to-end verification; no money movement, migration deployment, merge, or public release occurred.

### Retroactive commission evidence pipeline boundary audit — 2026-11-12

- Re-read `retroactive-commission-readonly.ts`, its regression tests, and the descendant coverage/query-plan modules. The root analyzer accepts caller-supplied pages and a caller-supplied scan proof; it validates cursor continuity, duplicate allocation identities, and expected/scanned row-count equality, but it does not acquire a database snapshot or independently establish the expected population count.
- The descendant family validator checks a declared inventory of 33 logical families, shared snapshot IDs, page/cursor continuity, row identities, allocation scope, and reviewed discriminator/cursor metadata. Its own module contract explicitly states that it validates coverage metadata only and does not execute SQL or prove database snapshot isolation.
- The closed query-plan builder emits read-only, non-executable descriptors only. The three currently blocked families remain `gold_reference_price_snapshots`, `gold_reference_conversion_records`, and `external_payment_liability_evidence`; tests correctly require these to remain explicit blockers rather than synthetic zero-row results.
- Inspected `src/lib/api/commerce.functions.ts`: it does not import or expose the retroactive analyzer. No executable loader, operator endpoint, or writer integration was established in the reviewed source. Accordingly, this pass does not claim an operational end-to-end historical population scan; the existing modules are validation/planning primitives, not a production data pipeline.
- **Required next engineering boundary:** before any operational report, implement a separately reviewed read-only D1 loader that obtains a consistent snapshot (or an explicitly bounded repeatable snapshot strategy), derives expected counts from the same snapshot, executes every approved family plan with stable composite keyset pagination and exact lineage/discriminator filters, and records per-family query/count/cursor evidence. Keep the three unverified families blocking reconciliation until schema/lineage/provider evidence is proven. Any future compensation writer remains a separate approval-gated project and must never mutate original allocation/order snapshots.
- No source/runtime/financial behavior changed in this audit. No D1 query was executed, no Bun test was run locally, and no financial action, migration deployment, merge, or public release occurred. The prior report commit `ab375ecd3497ddb7ae8cdb943a718006eb10b155` now reports CircleCI `verify` success.

### Order cancellation ambiguous-commit recovery — 2026-11-12

- Source review found that merchant cancellation previously caught every rejected D1 batch and returned a rollback message without a primary readback. Because a rejected D1 batch acknowledgement does not prove rollback, this could misreport a cancellation that had committed; the existing conditional stock restoration prevented a second restoration, but the outcome was not reconciled.
- Added a fail-closed cancellation evidence predicate requiring terminal `cancelled` state, exactly one cancellation audit event, and the exact event identity/merchant actor for the attempted write. The cancellation handler now reads prior terminal cancellations before retry, wraps the atomic status/stock/event batch in primary-session readback recovery, confirms a commit-after-ack-loss only from the exact durable event, and otherwise reports an unverified outcome without repeating the stock update.
- Added regression tests for the exact success evidence and for rejection of missing, duplicate, wrong-actor/event, and non-terminal evidence. Existing SQLite migration tests continue to cover double-cancellation stock restoration exactly once and cancellation/fulfillment mutual exclusion.
- Code commits: predicate `e4a35209eaea6e6ede685aabd3c979d4c8d3f046`; predicate tests `0d0a85b039aa659bff1719ba8563ec86f4540ec9`; handler integration `513d69498c7b881b864287fb107a99c76db4727c`. The handler integration's exact CircleCI status was pending at report preparation; poll that commit before marking it successful.
- This correction does not alter commission policy, order eligibility, or the cancellation state machine. No production D1 write, local Bun run, merge, deployment, or public release occurred.

### Horizontal referral settlement evidence contract coverage — 2026-11-12

- Reviewed the referral settlement writer's expected-row construction and exact readback against migrations `0174` and `0178`. The writer derives one entitlement per transaction-referral beneficiary from the unique matching route participant, includes product/canonical identity, restock epoch, route/chain/hop, order snapshot, and fulfillment evidence, and compares the full persisted entitlement rows during readback.
- Added `tests/referral-settlement-horizontal-entitlement-contract.test.ts` to lock the writer-to-migration contract: unique source participant, complete entitlement identity, reward-trigger materialization, settlement commit guard, and reward/audit/commit ordering.
- **Coverage boundary:** the existing `referral-settlement-attribution-sqlite.test.ts` already builds a real sequential A→B→C route fixture, exercises entitlement materialization and the three-per-restock-epoch cap, and invokes `settleHeldReferralReserve` in the missing-materializer case to prove the atomic settlement is rejected and rolled back. The new source-contract test is an additional guard over writer-to-migration field parity and ordering, not a replacement for those SQLite integration cases. The general writer SQLite fixture remains focused on non-routed settlement cases.
- Test commit `ec3b4edc81827c0868cfd5bb22242bfee99e39c4` had CircleCI `verify` pending when this report entry was written. No payout, reserve release, live D1 write, migration deployment, merge, or public release occurred.

### Fulfillment route-evidence readback hardening — 2026-11-12

- Reviewed all three fulfillment completion boundaries in `src/lib/api/commerce.functions.ts`: replay of an already-fulfilled order, the in-batch fulfillment guard, and recovery after an ambiguous D1 batch acknowledgement.
- The route-evidence predicates previously required a matching snapshot ID and hop count, but did not independently compare the fulfillment evidence chain and terminal hop to the immutable snapshot, count the persisted ordered snapshot-hop rows, or confirm that the snapshot terminal hop receives the fulfilled order's exact product and merchant.
- Strengthened all three predicates with those exact checks. This is defense in depth around migration `0146`'s immutable snapshot/evidence model and its insert-time evidence validation; it does not replace the database constraints.
- Added a regression contract test to `tests/order-fulfillment-idempotency.test.ts` requiring all three paths to retain the same chain, terminal-hop, hop-count, child-row-count, and terminal receiver checks.
- Commits: implementation `a9c775f71c6aa52971e20e1cc30b0da597990f4a` — CircleCI `verify` success; regression test `762c9e82bc8c303d26e10d60335aff4cf72b43cb` — CircleCI `verify` success. Branch comparison against `5e4bc94b53bfe376f3fb6f6f86f24b5a7b4066a7`: 48 commits ahead, 0 behind.
- The regression addition is a source-contract test; it does not claim a new D1/browser end-to-end execution. No local Bun run, production D1 write, financial payout, migration deployment, merge, or public release occurred.

### Fulfillment replay route-snapshot contract alignment — 2026-11-12

- A deeper comparison against the shared `ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL` showed that the fulfillment recovery predicates, although strengthened in the preceding pass, still checked only the snapshot header, hop count, and terminal receiver. They did not reuse the full placement-time proof for the exact snapshot idempotency key, chain/root/canonical identity, contiguous ordered child hops, and the matching route intent plus legacy-hop link.
- Reused the existing shared complete-snapshot SQL contract in all three fulfillment readback paths (completed-order replay, in-batch fulfillment guard, and ambiguous-batch recovery). The guard statement was changed to a template literal so the same SQL contract is evaluated rather than duplicated or approximated.
- Extended the fulfillment source-contract regression test to require the shared predicate at the placement path and all three fulfillment paths, in addition to the individual chain/terminal assertions.
- Commits: implementation `76a87e9d8121dca0442db610ac9f6f81e66c8bc7`; regression test `a645aa62ca03c96caf441b650856b9b9f832e5ee` (assertion count corrected in `a72d66ad952506a40159672c66072f2a08331f24`). At report preparation, CircleCI `verify` for `a72d66a` was pending; earlier implementation commit `76a87e9` had `verify` success. Do not mark the final test commit successful until its status is polled.
- No local Bun run, production D1 write, financial payout, migration deployment, merge, or public release occurred.

### Fulfillment recovery settlement-predicate fail-closed guard — 2026-11-12

- Audited `executeFulfillmentBatchWithRecovery` and its caller. The helper already failed closed for missing/incomplete primary readback and retained a pending state when settlement execution failed.
- Found one uncovered exception boundary: `needsSettlement(readback)` was evaluated outside a guard. If the settlement-eligibility predicate itself failed, the exception escaped the recovery outcome instead of returning a controlled unverified state. Treating that failure as “no settlement required” would be unsafe; the helper now returns `unverified` and does not call settlement.
- Added a regression test asserting predicate failure cannot claim successful recovery or invoke settlement.
- Commit `c202b2cfaa344069ee8444c5283f3f85e055282b` contains the helper guard; `f71408cda1a78844a440c3749fcf7bdca1b2b1e8` contains the regression test. CircleCI `verify` for `f71408c`: success.
- This is helper-level failure-path coverage; it does not claim a new production D1 or browser E2E run. No local Bun execution, production write, payout, migration deployment, merge, or public release occurred.

### Concurrent merchant cancellation readback reconciliation — 2026-11-12

- Reviewed the cancellation handler's ambiguous-batch recovery for two same-merchant requests racing on the same pending/accepted order.
- Found that the losing request's readback was keyed to its own newly generated cancellation event ID. If the competing request had already committed the one valid cancellation event, the loser could fail to recognize the durable winner because its generated event ID was never inserted.
- Changed the ambiguous-outcome readback to require the cancelled terminal state, exactly one cancellation event, and that event's actor to be the authenticated order-owning merchant. It no longer requires the losing request's unused event ID. This remains fail-closed for duplicate events, wrong actors, and non-cancelled states through `isCompleteOrderCancellationReadback`.
- Added a regression test for the concurrent retry evidence shape. Commit `ce6648e6209f2ee2902b62a31bafec343b7eac4a` contains the readback correction; `6168198eea3cd4810265e82579ecd448de72b1fe` adds the test. CircleCI `verify` for `6168198`: success.
- The test validates the evidence predicate, not a live concurrent D1 race. No local Bun run, production D1 write, payout, migration deployment, merge, or public release occurred.

### Referral settlement and stockout-route lifecycle audit — 2026-11-12

- Re-audited the settlement writer, attribution resolver, route-role projection, entitlement migrations, and SQLite integration coverage after the concurrent-cancellation work.
- Confirmed the routed-settlement race test is a real database-level contention fixture: two competing allocations consume the remaining merchant/product/restock-epoch entitlement slots between the losing allocation's first attribution read and its batch. The losing settlement rolls back, rebuilds attribution from the primary-backed reader, and conserves its referral reserve in Budget Surplus without creating a reward or entitlement. This is stronger than a synthetic batch-error-only test.
- Confirmed settlement readback compares exact expected rows across reserve reclassifications, vertical rewards and path contributions, transaction rewards, horizontal entitlements, route-role evidence, Budget Surplus, audit identity, reserve balance, and aggregate conservation. The settlement commit guard independently requires exact horizontal entitlement evidence.
- Audited sequential route lifecycle guards: chain sequence (not the legacy per-source attempt counter) determines the final third-hop listing hide; route rows and hop rows preserve source restock-epoch evidence; route products cannot fork into another chain. Existing migration tests explicitly cover the third sequential hop even when each source product's legacy attempt counter is one.
- No additional code defect was established in this pass, so no speculative implementation change was made. This audit does not claim a production D1 race test or payout test. No local Bun run, production write, payout, migration deployment, merge, or public release occurred.

### Partial ledger reversal / reserve terminal-state audit — 2026-11-12

- Rechecked `partial-ledger-reversal.ts` and its tests. The helper performs exact BigInt decimal validation, preserves source currency/precision/definition-release equality, and caps cumulative reversals at the original earning. It explicitly does not authorize, persist, or settle a reversal; the caller-supplied release ID is not registry-membership proof.
- The disposable SQLite prototype test is not a production migration or writer. It models an isolated `reserve_sources` table, append-only reversal rows, source-context guards, and cumulative caps. Its source status intentionally remains unchanged; it does not prove an integrated production ledger reversal path or concurrent D1 serialization.
- Confirmed migration 0179 blocks status-only cancelled/reversed transitions and terminal-state reopening for both vertical and transaction referral rewards. Migration 0079 requires a compensating TAHAWY aggregation-book reversal before changing a claimed vertical reward; migration 0157 separately blocks Association TAHAWY reversal until paired minor-unit and TAHAWY controls exist.
- Confirmed the referral settlement ledger (0122/0123) is a reserve reclassification/settlement mechanism, not a partial reversal writer. No production persistence endpoint or transactionally serialized partial-reversal workflow was established by this review.
- Safe boundary: retain the pure validator as a validation primitive; do not expose it as an operational financial action. A production implementation still needs a server-resolved immutable source record, currency-definition registry membership proof, source-scoped idempotency/readback, concurrency-safe cumulative cap, append-only compensation facts, paired TAHAWY/minor-unit treatment where applicable, and audit evidence in one atomic transaction. Keep reward terminal transitions blocked until those controls exist.
- No payout, financial mutation, migration deployment, merge, or public release occurred. No local Bun execution was performed.

- Additional TAHAWY aggregation-book check: migration 0072 permits one immutable reversal row per original claim and requires exact equality of beneficiary, route, entitlement identity, amount, currency, source precision, FX snapshot/context, and policy version. This is a full-claim compensating record, not a partial-reversal ledger. The database also explicitly disclaims payout/minting/conversion behavior. Migration 0152 tightens claim eligibility to an exact held beneficiary, and 0117 requires the source order to be fulfilled.

### TAHAWY currency-context threshold isolation — 2026-11-12

- Re-audited the pure aggregation planner, currency-context summarizer, aggregation-book migrations, and SQLite migration tests.
- Identified a misleading regression assertion: the mixed-currency test summed raw TAHAWY values from USD/EUR/SAR contexts into one scalar, despite the module contract forbidding cross-currency aggregation. Replaced it with a stronger threshold-isolation fixture: each currency independently holds 5,000,000,000 TAHAWY (50 provisional units), while a hypothetical cross-currency sum would exceed the 100-unit threshold. The test now asserts all three contexts remain separate and none independently unlocks the threshold.
- The implementation already partitions by source currency and minor precision; no production behavior change was necessary. This was a test-contract correction, not proof of a live wallet or conversion path.
- Confirmed migration 0072 is an immutable claim/compensation evidence book with one source claim and one full matching reversal; 0116/0152 enforce held-source reservation and exact beneficiary matching; 0164 blocks replacement semantics. These controls do not mint SWENETR, pay live currency, or enable conversion.
- Important architecture boundary: the helper's 100,000,000 TAHAWY-per-planned-SWENETR-unit ratio is explicitly provisional and must not be treated as the approved TAHAWY denomination. The approved precision rule is 100,000,000 TAHAWY per smallest live-currency unit; any future SWENETR-unit denomination/threshold remains disabled pending separate legal and accounting approval. No cross-currency pooling or FX conversion is authorized.
- No live aggregation workflow, payout, minting, conversion, production mutation, migration deployment, merge, or public release was performed. No local Bun execution was performed.

### Association stock-availability eligibility guard — 2026-11-12

- The fulfillment-time Association candidate query and its guarded reward insert previously required an active, verified, exact-canonical-product listing and three fulfilled sales, but did not require current positive stock. The database context guards likewise did not reject a matching product whose stock had reached zero.
- Updated candidate discovery and the guarded insert predicate to require `p.stock > 0`, so an out-of-stock matching listing is not counted as an eligible Association recipient.
- Added migration 0180 with independent insert-time guards for both the minor-unit Association ledger and the TAHAWY Association ledger. This prevents future/direct write paths from bypassing the availability rule.
- Added SQLite regression coverage proving both reward ledgers reject an otherwise eligible merchant when the exact matching product is out of stock, with no reward row persisted.
- This change implements the existing rule that an out-of-stock merchant does not receive an Association share; it does not alter the separate transaction-referral path or the commission percentages.
- CI status is pending at report authoring time. No local Bun run, production migration deployment, financial payout, merge, or public release occurred.


### Association listing-state regression expansion — 2026-11-12

- Extended `tests/association-tahawy-pool-guard.test.ts` beyond the zero-stock case to cover three independent invalid listing states: inactive listing, soft-deleted listing, and listing ownership changed to another merchant.
- Each scenario attempts both the minor-unit Association reward insert and the TAHAWY Association reward insert, then asserts that neither ledger persists a row. The fixtures retain the otherwise valid fulfilled order, exact canonical product, active membership, and three-sale eligibility context, isolating the listing-state guard.
- Test commit: `1e2915572a2e126a1af586cba4a0166ff7b57e0f`. CircleCI `verify` was pending at report update time; do not treat this regression as passed until the check completes.
- This is SQLite migration-history test coverage only. No local Bun run, production D1 write, payout, migration deployment, merge, or public release occurred.


### Association fulfillment write-predicate alignment — 2026-11-12

- The Association candidate query already selected only active, non-deleted, positive-stock exact-canonical listings. Migration 0180 also independently rejected out-of-stock rows in both Association ledgers.
- The deeper fulfillment-handler review found two application-level recheck predicates that had not been updated with the stock condition: the minor-unit insert's second eligibility EXISTS clause and the TAHAWY reward insert's eligibility EXISTS clause. The minor-unit snapshot subquery already included positive stock; the missing second predicate could still cause a zero-row/trigger-rejected write under a stock change, and the TAHAWY predicate relied solely on the database trigger.
- Added `p.stock>0` to both missing write-boundary predicates so candidate discovery, snapshot evidence, and both ledger insert predicates express the same availability rule. The database trigger remains the independent final guard.
- Added `tests/association-fulfillment-stock-contract.test.ts` to lock the candidate, minor-unit snapshot/recheck, and TAHAWY recheck predicates together.
- Implementation commit: `f7372268a9bbfd227b5ef77ca4693cc4a95e58c8`; source-contract test commit: `6e044c90fde9bbc1fe837df910deabaae0c54be6`. CI status must be checked on the latest report commit before this work is called verified.
- No local Bun run, production D1 write, payout, migration deployment, merge, or public release occurred.


### Association minor-unit reserve/surplus conservation regression coverage — 2026-11-12

- Reviewed migration 0063 and confirmed the Association minor-unit INSERT caps include existing Association rewards, commission reserves, and Budget Surplus entries; migration 0102 separately keeps the UPDATE reward cap aligned with Budget Surplus.
- Added SQLite migration-history tests proving a new minor-unit Association reward is rejected when an existing Association Budget Surplus entry or Association reserve would cause the shared allocation pool to be exceeded.
- The tests assert the attempted reward leaves no row and the pre-existing reserve/surplus fact remains unchanged.
- Test commit: `e2d319e02a1c63c3725dd184ddfce2c14d9f75a5`. CI status is pending until confirmed by the provider.
- No production D1 write, payout, migration deployment, merge, public release, or local Bun execution occurred.


### Association reserve reverse-direction conservation tests — 2026-11-12

- Extended the Association minor-unit pool regression suite to test the opposite write direction: reserve insertion after an existing reward, and reserve amount update in the presence of both an existing reward and Budget Surplus.
- Both cases assert the over-cap write is rejected and the pre-existing ledger facts remain unchanged.
- Test commit: `e45c3b06acf416cc5c1f76e160cf2bda276d4771`. CI must be checked separately; the prior report-only commit `bdd9e90` had a failing CircleCI status, while the underlying test commit `e2d319e` was green.
- No production D1 write, payout, migration deployment, merge, public release, or local Bun execution occurred.


### Association equal-split and no-recipient pool conservation — 2026-11-12

- Added SQLite migration-history coverage for a three-merchant Association allocation: equal held awards of 3 minor units each plus the exact 1-unit indivisible remainder in the Association Budget Surplus ledger.
- The test verifies three distinct recipient merchants, exact 9 + 1 conservation against the 10-unit allocation pool, and rejection of any additional reward after the pool is fully accounted for.
- Added the no-eligible-recipient case: the complete 10-unit Association pool is recorded in the Association Budget Surplus bucket, with zero reward/reserve balance; a subsequent reserve overrun is rejected.
- Test commit: `c89b50e64152c95548c7d5d8e520496f83d31275`. CI status must be confirmed separately.
- This validates the SQLite migration constraints and ledger arithmetic, not the live D1 fulfillment handler or production settlement. No production D1 write, payout, migration deployment, merge, public release, or local Bun execution occurred.


### TAHAWY Association full-pool no-recipient routing — 2026-11-12

- Found a concrete asymmetry in the fulfillment allocation path: the live-currency Association pool already routes the full amount to its Association Budget Surplus bucket when there are no eligible merchants, but the parallel TAHAWY allocation path only recorded floor-division remainder when eligible rewards existed. With zero eligible merchants, the TAHAWY component had no corresponding recipient or TAHAWY-surplus entry.
- Updated the fulfillment batch builder to add the entire positive TAHAWY Association component to `budget_surplus_tahawy_entries` with reason `no_eligible_merchants`, guarded by the allocation identity, absence of Association TAHAWY rewards, absence of an existing Association TAHAWY surplus entry, and a stable allocation-scoped idempotency key.
- Added SQLite migration-history coverage proving the full pool is recorded in the separate TAHAWY surplus ledger and that a further amount above the pool is rejected by the exact-arithmetic database guard.
- Implementation commit: `76928da3d577c1cc5e1c8144e7ff8097378ea0cf`; test commit: `c2d85fd8816c3ffe1949b37a3d2c972f5ba9d3fe`. CI status to be checked.
- The test validates ledger constraints and arithmetic, not a live D1 fulfillment batch. No production D1 write, payout, migration deployment, merge, public release, or local Bun execution occurred.


### Association TAHAWY primary-readback conservation — 2026-11-12

- Extended the ambiguous-fulfillment primary readback to retrieve every Association TAHAWY reward amount and every Association TAHAWY Budget Surplus amount alongside the immutable allocation component.
- Added an arbitrary-precision BigInt validator. It rejects malformed rows and any projected total above the Association component. It deliberately permits a lower projected total: amounts not yet awarded or moved to surplus remain held in the component accrual while eligibility is unresolved or integer-floor allocation produces no positive reward.
- Added focused tests for exact conservation, a held/unprojected balance, over-allocation, values beyond signed 64-bit range, malformed values, and source-contract wiring from the fulfillment readback to both ledgers.
- This readback runs on the recovery path after an ambiguous/rejected fulfillment batch; it does not establish an independent post-acknowledgement audit of every successful batch. Database triggers remain the write-time cap. No claim of end-to-end TAHAWY claim settlement is made.
- Implementation/helper commits: `49f032a9463a61aa0d2ba7a55e6b01cb08caa662`, `90232ee39dadcb83eb074eb413f8b8ead2c1b6a4`, `4d2da1e845bf41986407824a60d03fdaaf455bfc`, `3adab9c58effa4e877e99e0442f1e10183d1a887`. Test commits: `084201ea597a6199ba7a1c163459e27164be2ffe`, `a1ac2d62e9f940382686c39b3f9f8d06c8571a5d`, `2ba395c4d0bacbc83437631ac5255f98bffc837f`. CI status checked separately per commit.
- No production D1 write, payout, migration deployment, merge, public release, or local Bun execution occurred.


### TAHAWY aggregation claim primary readback and replay verification — 2026-11-12

- Added an exact claim-evidence predicate covering claim ID, account owner, entry kind, route, source family and ID, TAHAWY amount, source currency, currency precision, and idempotency key.
- The new-claim endpoint now reads the inserted row back through its first-primary session and acknowledges success only when every persisted field matches the server-derived source evidence.
- Hardened both replay paths: a pre-existing idempotency claim is checked against the current source entitlement and canonical currency precision; an ambiguous insert retry must match the complete expected claim evidence, not merely owner/route/source identifiers.
- Added unit tests for missing evidence, wrong entry kind, and every identity/amount/context mismatch, plus source-contract tests proving the endpoint wires exact readback into new, idempotent, and concurrent retry outcomes.
- The aggregation workflow remains a record-only route choice. SWENETR issuance, live-currency settlement, direct-live-currency route choice, and market trading remain disabled. No payout or conversion was introduced.
- Helper commit: `64646eddb33ccfa3b12fc44149623375f8e85c04`; endpoint commits: `398ee8dac1f80d86817ddef06e2d12d3ab38390b`, `d6db3899b5ba842428ff0984bcd2f6160e979d9b`, `944e7659944ac110e59d0c8845b41bb6f8c6c262`; test commits: `7e275b3d11c2186e121f309dd3e1997edbe476bf`, `148b4a3e578ba8c73989a5833a94d644e6ca2d89`, `a4efade1670491ae043616fa7c5309c330d70b45`. CI checked separately; final statuses pending at report authoring.
- No production D1 write, payout, migration deployment, merge, public release, or local Bun execution occurred.


- Follow-up hardening: the exact claim evidence now also includes `source_amount_minor`, with server-derived minor-unit amount compared on initial insertion readback, idempotent replay, and ambiguous-insert retry. This closes the gap between the TAHAWY amount/currency snapshot and the original sale-currency amount. Added a mismatch regression case. Commits: `d9061a74a4743cd16bcecf9053cfc3bb1e8d144d`, `4f014b02659fe044203ca0045d31fc14762aefa8`, `721bcdd1fa385ae08f5b4273b287de7f32993e33`. CI status checked separately; latest test commit pending at this report update.


### TAHAWY claim replay: active source and paired Association ledger — 2026-11-12

- Audit found that an idempotent replay verified claim identity and copied source amounts, but did not re-confirm that the source order remained fulfilled and the source entitlement remained held. For Association, it also did not re-check that the paired minor-unit reward remained held.
- Updated the replay source reads to include source status and order status; Association reads now also include the paired `association_pool_rewards.status`. Replays fail closed unless the source is still held, its order is fulfilled, and the paired Association row is held.
- Applied the same paired-held requirement to first-time Association claims, in addition to the existing database-side exact owner/amount/currency/source and fulfilled-order guards.
- Added a source-contract regression test for replay and initial Association paired-state checks.
- Implementation commit: `2a8a35f4954883771e4397498345ac15c10c9ce5`; test commit: `30bd6644c0e8d4b22f9aa3dc0e24ef1cf415134f`. CI checked separately; test commit pending at report authoring.
- No production D1 write, payout, migration deployment, merge, public release, or local Bun execution occurred.


### TAHAWY concurrent retry evidence completeness — 2026-11-12

- A focused review of the newly added exact-evidence predicate found that the ambiguous-insert retry SELECT/type did not yet include `entry_kind`, and its expected evidence omitted `source_amount_minor`. That would prevent the retry path from satisfying the same exact predicate used by the initial readback.
- Corrected the retry primary read to select the full claim evidence, including entry kind and original minor-unit amount; supplied the server-derived source amount to the predicate.
- Added a source-contract regression asserting that every field required by the predicate is selected and compared on the retry path.
- Implementation: `fd2ccdec459f14901f7d3ac451bdfef4a9c8ffb8`; test: `4275884853ad104f2dcf1b03e2db2e45cf535882`. CircleCI verify succeeded on both commits.
- This closes a retry-evidence completeness gap; it does not establish a live concurrent D1 race test or enable settlement.
- No production writes, payouts, migrations deployment, merge, or public release.


### TAHAWY compensated-claim replay retirement — 2026-11-12

- Follow-up audit compared the idempotent claim replay path with migration 0072's append-only reversal model. The original claim row remains present after compensation, so checking only that the source reward is still held and the claim evidence matches could incorrectly acknowledge a previously reversed claim.
- Updated all three acknowledgement paths (existing idempotency replay, ambiguous-insert retry, and initial primary readback) to query whether an exact reversal row references the claim's ID. Any compensated claim is now rejected for replay/acknowledgement; the historical claim and reversal rows remain untouched.
- Added an API source-contract regression and a SQLite integration regression using the actual migration-backed TAHAWY book schema to prove the compensating row is detected.
- Implementation commit: `ce8554ec5deaadea57d052e6ab040791ea89dd6b`; test commits: `7980e4a9319d89f541e9fffd1fcaecd6fe7c9def`, `429d109323612d3aa7b3d5deeeaba19493dcd655`. CI for the latest integration-test commit was pending at report authoring; do not treat this work as CI-verified until the check completes.
- This prevents replay acknowledgement of an already-compensated claim. It does not implement a serialized claim/reversal transaction, a production compensation writer, or any payout/settlement. No production writes, migration deployment, merge, or public release.

### TAHAWY ambiguous-insert retry source revalidation — 2026-11-12

- Audit found that the claim endpoint's ambiguous-insert retry path verified the existing claim row and absence of a compensating reversal, but reused the pre-insert source snapshot. Unlike the normal idempotent replay path, it did not re-read the entitlement's beneficiary/status/order status or the paired Association ledger state.
- Updated the retry path to re-read the source from the first-primary session after an ambiguous insert failure. It now requires the same authenticated beneficiary, a still-held source, a fulfilled order, and (for Association) a still-held paired minor-unit reward before exact claim evidence can acknowledge the retry. Currency precision and source minor amount are derived again from the fresh source row.
- Added a regression contract test covering the fresh source read and each fail-closed condition.
- Implementation commit: `a089a2de6fcd5b3931dbb475aeaac33c9c2f23aa`; test commit: `cb3919d29737ecef690dfab12ea25c687898e1ae`. CircleCI `verify` succeeded on both commits. The report update commit also passed CircleCI.
- This closes stale-source acknowledgement in the ambiguous-insert retry path. It does not serialize claim creation against a concurrent reversal transaction, add a production compensation writer, or enable payouts/settlement. No production writes, migration deployment, merge, or public release.

### CI reconciliation and remaining claim/reversal race boundary — 2026-11-12

- Follow-up status polling confirmed CircleCI `verify` success for the compensating-reversal integration test commit `429d109323612d3aa7b3d5deeeaba19493dcd655`, the earlier report commit `5426bff6f67e9209481004fea23cce2c4216058d`, and the current report head `8d449b248152e7a035927d018f27adf4fe1722f9`. This supersedes the earlier “pending at report authoring” note for those exact commits.
- Re-reviewed migration `0072`: claim/reversal book rows are append-only; reversal must exactly match its original claim; each claim can have at most one reversal. Migration `0152` enforces exact held beneficiary at claim insertion; `0117` requires a fulfilled order. Association source reversal remains blocked by `0157`; Referral Tree terminal status changes remain fail-closed under the later reviewed-controls guard.
- Remaining concurrency boundary: the API's source read, claim/reversal existence check, and response are not one demonstrated serializable transaction. A compensating reversal could theoretically be appended after the readback predicate and before the acknowledgement returns. The current code has no production compensation writer or transactionally serialized claim/reversal coordinator, and the available tests do not prove production D1 race ordering. Do not claim this race is closed.
- Next safe work is to specify and test a single source-scoped transaction/serialization contract before implementing any compensation writer. Until that exists, keep the current fail-closed terminal-state guards and keep payouts, conversions, and production ledger mutations disabled.

### TAHAWY claim/compensation event-order contract — 2026-11-12

- Added `docs/PDSE-TAHAWY-CLAIM-REVERSAL-LINEARIZATION-CONTRACT-20261112.md` as a design-only contract.
- It defines the successful exact first-primary claim readback as the claim acceptance linearization point. A compensation committed after that point is a subsequent immutable event that retires the claim for current-active reads; it does not erase the historical acceptance. If compensation is visible before the acceptance readback, the claim must fail closed.
- The contract requires all future compensation legs, paired Association projections, permitted source transition, authorization/audit evidence, and conservation controls to share one atomic write unit, followed by exact primary readback. It also defines deterministic ordering, duplicate/conflicting replay, over-compensation, partial Association, and lost-ack test cases.
- Documentation commit: `0152a2282f3d9f16943cd8e846ab14d9bcc22013`.
- This is not a production concurrency fix and does not claim hosted D1 race verification. A compensation writer remains blocked pending owner-approved accounting/authorization decisions, source-time currency provenance, and a hosted D1 execution-model test. No migration, endpoint, ledger mutation, payout, deployment, merge, or public release was made.

### Deterministic claim-then-compensation history regression — 2026-11-12

- Extended the migration-backed TAHAWY source-context integration suite with a deterministic ordered-event fixture: a claim is initially active; an exact later reversal retires it for current-active queries; both immutable rows remain present and linked in history.
- This tests event ordering and historical preservation in SQLite only. It is not a simultaneous D1 race test, does not prove Worker transaction isolation, and does not implement a compensation writer.
- Test commit: `59b2d64062ebf113913da8744397a9c679546e6c`. CircleCI status is pending at report authoring; verification is not claimed until the check completes.

### Association TAHAWY paired-projection claim lock — 2026-11-12

- Added migration `0181_tahawy_association_claim_locks_paired_projection.sql`.
- The database now rejects a new Association TAHAWY aggregation claim unless the exact matching minor-unit reward exists and is held, with matching allocation/order/merchant/currency and exact source minor amount; the TAHAWY source amount/currency must also match the claim.
- While an active TAHAWY claim exists, the paired Association minor-unit reward cannot transition away from `held`. This closes the paired-ledger read-then-insert/status-change gap at the SQL boundary; it does not authorize paired reversal or payout.
- Added migration-backed regression cases for valid exact pairing, attempted paired status transition after claim, non-held pair before claim, and mismatched amounts.
- Migration commit `208f9da0c96203f640d2d1d13d789d44d2202acc` — CircleCI verify passed.
- Test commit `32fe789816adbfb851bdf4bffbcf36edbe4c619c` — CircleCI verify pending at report authoring. No test success is claimed yet.
- This guard does not solve missing source-time currency-definition release provenance, and does not prove hosted D1 concurrent execution. No compensation writer, live financial mutation, payout, migration deployment, merge, or public release was performed.

### Exact source-snapshot enforcement for both TAHAWY claim families — 2026-11-12

- Added migration `0182_tahawy_referral_claim_exact_source_snapshot.sql`. A Referral Tree claim must now match the exact held source beneficiary, TAHAWY amount, source minor-unit amount, and currency at the database insert boundary.
- Together with migration 0181, the two source families now have DB-level exact claim binding: Referral Tree source snapshot; Association TAHAWY source plus exact held paired minor-unit projection. Association paired status is also locked while its TAHAWY claim remains active.
- Regression coverage exercises valid Referral Tree evidence and rejects mismatched TAHAWY amount, source minor amount, and currency. Test commit `685fa1835190e8cd5cb31f9a99bff0fca79f9d2a` is pending CircleCI at report authoring.
- CI verify passed for 0181 migration `208f9da0c96203f640d2d1d13d789d44d2202acc`, its paired-projection test `32fe789816adbfb851bdf4bffbcf36edbe4c619c`, report update `866f814bee027836df161874aff388afbf959390`, and 0182 migration `623924c2c9509071fffc461000bc878f049f46c8`.
- These insert guards bind immutable source snapshots but do not supply source-time currency-definition release provenance, an approved compensation writer, or hosted D1 race evidence. No payout or production mutation was performed.

### Association paired-lock hardening after claim reversal — 2026-11-12

- Follow-up review found that the paired minor-unit status lock must remain in force even after a TAHAWY-book reversal is appended: migration 0157 still blocks the Association source transition, and a TAHAWY-only reversal is not proof that the paired minor-unit projection was compensated.
- Corrected migration 0181 so any historical Association TAHAWY claim continues to lock its matching minor-unit row until a future reviewed paired workflow exists; the lock no longer disappears merely because a TAHAWY reversal row exists.
- Added regression coverage that inserts an exact TAHAWY claim and its exact book reversal, then proves the paired minor-unit row remains held and cannot transition independently.
- Correction commit `ff2a2b6a1fd5c7fa8653d27176135b882769f10a`; regression commit `d656c46836fb7da82bb3a5333300f9ed5e599d02`. CI was pending/not yet reported when this note was written.
- The prior report-only commit `be0a9f7c4626616ec5f8bd3a1ce0cb03976c0eda` has a failed CircleCI verify status; its commit changes only this report file. The available GitHub status response does not expose the failure reason. The preceding code/test commit `685fa1835190e8cd5cb31f9a99bff0fca79f9d2a` passed. Do not treat the failed report commit as code verification.

### D1 execution-model evidence and contract refinement — 2026-11-12

- Cross-checked the TAHAWY ordering contract against Cloudflare's current official D1 documentation:
  - D1 FAQ states each individual D1 database is single-threaded and processes queries one at a time: https://developers.cloudflare.com/d1/reference/faq/
  - Workers Binding API states `batch()` statements execute sequentially/non-concurrently as one SQL transaction and a failed statement rolls back the batch: https://developers.cloudflare.com/d1/worker-api/d1-database/#batch
  - `withSession("first-primary")` directs the first query to primary and subsequent session queries are sequentially consistent; it is not a transaction over the entire session.
- Updated `PDSE-TAHAWY-CLAIM-REVERSAL-LINEARIZATION-CONTRACT-20261112.md` to reflect these exact guarantees. The current one-statement claim INSERT relies on database BEFORE INSERT guards for atomic source validation; the later readback defines whether the claim or a concurrent reversal is first in the observed event order.
- Future multi-ledger compensation must use a single D1 `batch()` for all dependent writes, then exact primary/session-consistent readback. Hosted D1 testing remains required before implementing or releasing that writer.
- Contract update commit `86ef59203a66d9294c49cf280d47517328fb4baa` was pending CircleCI at report authoring.

### Order/source lifecycle cross-check — 2026-11-12

- Extended the linearization contract with the verified order lifecycle guards: 0010 makes `fulfilled` terminal, and 0012 blocks cancellation once a commission allocation exists. Since a TAHAWY claim requires a fulfilled allocated order, the order cannot later be cancelled through the database state machine.
- The contract now maps the full DB boundary: 0010/0012 order lifecycle; 0077/0117/0152 source eligibility; 0079/0160 source terminal-state protection; 0181 exact Association paired-projection claim and lock; 0182 exact Referral Tree source snapshot.
- Contract update commit `31802f0a1b90ce9af20161761ff33394571f5ea3` had no CI status returned at report authoring; status is unverified, not treated as success.

### TAHAWY source-time currency precision snapshot — 2026-11-12

- Added migration `0183_tahawy_source_currency_precision_snapshot.sql`: nullable, constrained `source_minor_digits` snapshots on `association_reward_tahawy` and `referral_tree_rewards`, immutable after insertion. Existing rows remain NULL because historical creation-time precision cannot be reconstructed safely from current runtime metadata.
- Updated Association fulfillment reward creation to persist the resolved exponent with the source entitlement.
- Updated Referral Tree settlement reward creation to persist the resolved exponent and include it in exact primary readback.
- Updated TAHAWY claim initial read, idempotent replay, ambiguous-insert retry, and claim/source matching to use the stored source-time exponent instead of recalculating it from current Intl metadata.
- Updated migrations 0181/0182 to require exact source precision equality at claim insertion. Legacy NULL precision sources fail closed for new claims.
- Added tests for legacy unknown precision rejection, precision immutability, Referral Tree and Association precision mismatch rejection, and source writer/API contract coverage.
- CI verify passed for migration and code/test commits: `5ddbc96`, `e470cc9`, `26a1580`, `8602b7e`, `3365a65`, `d156262`, `cd26d81`, `b643c21`, `f3fde62`, `bfbe1c4`, `b94adf0`, and `f5fafff`.
- Contract update commit `67bf24b443f5d90eb6d58cfa8f364ce6e9817668` records the new source-time evidence and explicitly retains the missing versioned ISO/ICU metadata provenance as a release gate. CI status was pending at report authoring.
- No guessed backfill for legacy rows, no compensation writer, no live financial movement, no migration deployment, merge, or public release.

### Paired Association precision snapshot extension — 2026-11-12

- Extended migration 0183 to add immutable source-time precision to `association_pool_rewards` as well as `association_reward_tahawy` and `referral_tree_rewards`.
- Association fulfillment now writes the same resolved exponent to both the minor-unit and TAHAWY projections. Migration 0181 requires both stored exponents to match the aggregation claim.
- Claim initial validation, replay, and ambiguous retry now read and compare the paired minor-unit exponent against the TAHAWY source exponent; missing or divergent pair metadata fails closed.
- Added regression coverage for mismatched paired precision and API/writer source contracts. CI verify passed for `5c1c476`, `f9b1e00`, `cd34a78`, `cd0e5a2`, `4987892`, and `29e8ec6`. Static contract test commit `bd9a4c2b7038d27562ec5d4f3c59ca6fb1a63211` was pending when this note was written.
- Updated the linearization contract in `470d4ce5c113d1c4b3a95c532857795889ce8644`; no CI result was available at report authoring.

### Paired Association minor-unit precision parity — 2026-11-12

- Extended migration 0183 with immutable `source_minor_digits` on `association_pool_rewards`, so the minor-unit and TAHAWY projections both retain the exponent resolved at fulfillment.
- Association fulfillment now writes that same exponent to both reward rows. Migration 0181 requires the claim exponent to match both rows; the API checks pair parity during initial validation, replay, and ambiguous retry.
- Added a mismatch regression and a precision immutability regression for the paired Association row. CI verify passed for migration `5c1c476`, guard `f9b1e00`, writer `cd34a78`, API parity `cd0e5a2`, fixture `4987892`, mismatch test `29e8ec6`, and source-contract test `bd9a4c2`. The report update `38d4c1f` also passed.
- The paired precision immutability test commit `bf7bc6235eabdc136e17b6e8af7d540531b23c55` had no CI status yet at report authoring; its result is not claimed.
- Current limitation remains: exponent is now immutable per new source, but the exact ISO/ICU currency metadata release is not versioned. Legacy NULL rows remain unclaimable; no speculative backfill.

### Currency release provenance and TAHAWY context continuation — 2026-11-12

- Reconciled the implementation-gap record with migration 0183: the persisted exponent is an immutable numeric snapshot from runtime metadata at reward creation, **not** a versioned ISO/registry provenance proof. Release identity and full product → order → allocation → descendant tuple remain absent.
- Tightened `summarizeTahawyAggregationByCurrencyContext` to require a non-empty, trimmed `source_currency_definition_release_id`; grouping, returned context and deterministic ordering now include the release ID. This prevents the pure helper from combining equal currency/exponent values from different future releases. It does not resolve or fabricate IDs and is not yet wired to persisted source rows.
- CI verify passed for helper commit `cc57afa02454b886d4a4e35a2cb38b6487c656a4`, regression tests `8ca13c9c3c0ba9e60768fbb8397238d5474976b1`, and gap-document update `85f0481ca8603d06259a5c3657c0493b8174de19`.
- Added a populated migration-tail assertion proving a legacy Referral Tree reward retains `source_minor_digits = NULL` after migration 0183. An intermediate test edit placed the assertion before the column existed and failed CI (`01b0401)); the assertion was moved to the post-0183 check. Corrected commit `470902a35a89943cae93b8bfd38c4e6f840f67c0` passed CircleCI verify.
- Attempted another byte-preserving retrieval of the official SIX List One XML from the execution environment; download failed. No original bytes, response headers, byte length, or SHA-256 were obtained. The earlier extracted XML text remains structural reconnaissance only and is not upgraded to raw-source evidence.
- No registry table/seed/release, no source-release backfill, no currency activation, no FX/settlement/payout writer, no production D1 test, no merge, and no deployment.

### Local D1 migration smoke coverage for TAHAWY precision — 2026-11-12

- Extended `scripts/test-d1-local.sh` (local-only Wrangler D1 emulator; no remote/preview flags) to assert `source_minor_digits` exists and remains nullable on `association_pool_rewards`, `association_reward_tahawy`, and `referral_tree_rewards`.
- The same local D1 smoke script now requires all three precision immutability triggers. This checks the actual Wrangler-applied migration result, not only SQLite unit-test fixtures.
- CI verify passed on the final script commit `66f5167eb1bc7bf5df1b7a53dc25ad1760c6f138`. Intermediate smoke-check commits `b474ebf` and `cef0a1c` also passed.
- A proposed extension to the separate HTTP/RPC harness was reverted because its CI result was failure and its assertion was not sufficiently isolated from the already-claimed-source unique constraint. The revert commit `036ac0e9bfe9e9d57aa61194e5c79ff3aaeca912` passed CI. No unverified HTTP/RPC harness change remains.
- The current D1 test gap remains deterministic claim-readback vs compensation ordering and single-statement claim acknowledgement loss. Existing local Worker tests cover claim authorization/idempotency but do not establish that race; no production-hosted D1 test is claimed.

### TAHAWY claim single-statement D1 lost-ack recovery — 2026-11-12

- Extended the test-only Worker binding adapter to inject a one-shot acknowledgement loss **after** the real `INSERT INTO tahawy_aggregation_book_entries` statement commits. The fault requires both the local-only Wrangler environment variable and an explicit test request header; production bindings are not aliased to this adapter.
- Extended the HTTP/RPC integration test to submit the beneficiary's TAHAWY claim through that injected fault, require the Worker log marker, and require the endpoint's primary-readback retry to return success for the exact durable claim.
- Added `docs/parallel-development-engine-20261110` to the CircleCI Cloudflare fault-test allowlist. This causes the branch's CI to build the test Worker, run server-transport checks, and execute the HTTP/RPC suite against disposable local D1.
- CircleCI verify passed on `15ba6af82feba048a0c4d90278b36dc986f6e91c`, after the worker adapter, script, and CI allowlist changes were all present. This is evidence for the local Worker/D1 claim statement lost-ack case, not hosted production D1.
- The separate compensation-before-final-readback race remains unimplemented. The current test adapter does not synthesize compensation or add a production writer; no live D1, payout, or settlement behavior was introduced.
- The local migration smoke additions for nullable precision columns and immutability triggers passed on `66f5167eb1bc7bf5df1b7a53dc25ad1760c6f138`. The release-aware pure aggregation helper and its distinct-release tests passed on `cc57afa` and `8ca13c9`.

### TAHAWY claim/reversal ordering integration coverage — 2026-11-12

- Extended the test-only Worker D1 adapter with a deterministic, local-only event-order hook for the TAHAWY claim INSERT. After the real claim statement commits, the adapter reads that exact row and inserts a fully matching compensating reversal before returning to the API handler. The hook requires the dedicated local Wrangler variable and an explicit request header; it is not present in the production binding build.
- Added a distinct Referral Tree fixture from the successful combined-attribution settlement path. The RPC must reject active success when its final primary readback sees the reversal. The test then replays the same idempotency key and verifies that replay remains rejected and the claim/reversal pair remains exactly one row each.
- Retained the separate Association claim lost-ack case: the claim INSERT commits, its acknowledgement is synthetically lost, and the API recovers by exact primary readback.
- CircleCI `verify` passed on test commit `ce784e04b078e8f7a53bfa27a9c51bd44f1d401a`. That branch run executes the Cloudflare fault-test Worker build, server-transport validation, and HTTP/RPC suite against disposable Wrangler local D1.
- The event-order test inserts a compensating row only through the test adapter to schedule the race; it does not add a production compensation writer, update source status, transition the paired Association projection, or enable payouts.
- The contract and this report distinguish tested behavior from remaining gaps: the local harness tests reversal-before-final-readback and lost-ack recovery. A later reversal after an already-completed successful readback is specified by the contract but is not yet separately injected. No hosted production D1 race, production migration, deployment, or financial operation is claimed.

### ISO 4217 source acquisition reconnaissance — 2026-11-12

- Verified SIX's current Financial Data Standards page identifies SIX as the ISO 4217 Maintenance Agency, links current List One XML and historical List Three XML, and states that the lists are made available online free of charge and change when currencies are created, withdrawn, or altered.
- Recovered the official List One XML endpoint from the SIX page. A secondary public mirror (`unitsml/iso4217`) describes its `raw/list-one.xml` as a verbatim snapshot published 2026-09-17 and its fetch script downloads from the same SIX endpoint; the fetched mirror XML root reports `Pblshd="2026-09-17"`.
- This is candidate-edition/source-chain reconnaissance only. No official response binary, response headers, byte length, SHA-256, or byte-for-byte mirror comparison was obtained. The mirror repository reports `NOASSERTION` for its license; free online availability does not by itself establish reuse/redistribution rights.
- No registry release, seed, activation, or historical backfill was created. The mirror is not promoted to authoritative artifact evidence. Official byte capture, comparison, parser validation, licensing review, and owner activation remain separate gates.

### Currency precision lifecycle inventory — 2026-11-12

- Inspected the product/order schema and current writers. `products` and `orders` persist integer minor amounts and currency codes but do not persist the minor-unit exponent or a currency-definition release ID.
- The current `createProduct` endpoint is EGP-only and hardcodes both `EGP` and `majorToMinorUnits(price, 2)`. `placeOrder` snapshots the product's price and currency, but not the exponent.
- Association reward creation and Referral Tree settlement resolve precision from current runtime `Intl` metadata at fulfillment/settlement time. Migration 0183 makes that observed reward-time exponent immutable, but it cannot prove the exponent used when the product price or order was first recorded.
- Added the product-to-order lineage gap and required additive migration sequence to `docs/CURRENCY-PRECISION-CONTRACT.md`. No schema or financial data was changed in this checkpoint; no legacy backfill was performed.
- Next implementation slice: add a nullable numeric precision snapshot to products and orders, preserve it from product creation through order placement, and make fulfillment/settlement writers consume the order snapshot. Keep non-EGP or otherwise unproven historical rows NULL and fail closed. A versioned currency-definition release ID remains a separate required layer; the SIX mirror is not an activated source.

### Product → order numeric currency precision snapshots — 2026-11-12

- Added migration `0184_product_order_currency_precision_snapshot.sql`: nullable `currency_minor_digits` on products and orders; EGP-only historical backfill to 2; non-EGP remains NULL; immutable product/order precision guards; order creation must inherit a known matching product precision; product currency cannot change after precision is snapshotted.
- Updated `createProduct` to persist the server-resolved EGP exponent and use it for major-to-minor conversion. Updated `placeOrder` to require the product precision snapshot, recheck it in the stock decrement predicate, and copy it into the immutable order row.
- Updated fulfillment Association reward creation and Referral Tree settlement to consume `orders.currency_minor_digits` rather than re-resolve current runtime metadata at fulfillment time. Complete order replay now requires a valid persisted precision snapshot.
- Added populated migration coverage for legacy EGP product/order backfill, new EGP product/order insertion, unknown USD precision remaining NULL, rejection of an order against that unknown currency, and rejection of precision/currency mutation.
- Extended local D1 smoke checks for product/order precision columns and immutability/matching triggers.
- CircleCI `verify` passed on the complete code/test commit chain through `f7cf17a8a6c8ac9ab08cc2076170d364f7bc55ee`.
- Remaining provenance limitation: EGP digits are still resolved from runtime `Intl` at product creation; no versioned currency-definition release ID is stored. Reporting/comparison FX conversion precision also remains runtime-derived. No non-EGP precision is guessed, and no currency registry release was activated.

### Order-bound reporting FX conversion precision — 2026-11-12

- Updated `createOrderReportingConversion` to load the fulfilled order's persisted `currency_minor_digits`, reject missing/invalid precision, and use that exact source exponent for conversion arithmetic.
- Hardened `persistCurrencyConversion`: it currently accepts only order references, re-reads the fulfilled order, and verifies exact source amount, currency, and precision against the persisted order snapshot before inserting a conversion. Caller-supplied source precision is no longer accepted as the source of truth.
- Target precision remains runtime `Intl`/ICU-derived and must match the requested target digits. Neither source nor target currency-definition release IDs are yet stored on `currency_conversions`; this remains a registry-provenance gap. Settlement conversions remain blocked.
- Updated writer integration tests to use a migrated EGP order and reject changed source amount/currency/precision, unsupported reference types, and target precision mismatch.
- CircleCI `verify` passed on code/test commit `35cda6b38c1e4feb447f000c18481ae00e8721a3`.

### Worker/D1 order precision copy verification — 2026-11-12

- Extended the local HTTP/RPC Worker suite to place a routed order through the actual `placeOrder` endpoint and query the persisted product/order pair. The test requires `products.currency_minor_digits=2` and `orders.currency_minor_digits=2` for the EGP fixture, proving the endpoint copies the product snapshot rather than relying only on the migration trigger.
- CircleCI `verify` passed on `09163536c945524061898dc8bb3ff09caac01e39`; this includes the migration suite, order placement integration, local D1 migration smoke checks, TAHAWY lost-ack/reversal ordering scenarios, and conversion writer source-snapshot tests.

### Precision backfill scope tightened — 2026-11-12

- Narrowed migration 0184's legacy order backfill: an EGP order receives precision 2 only when its linked product is also EGP and has the matching product precision snapshot. Historical non-EGP products/orders remain NULL; mismatched EGP order/product lineage also remains NULL.
- Added populated-migration coverage for a legacy USD product/order pair, proving both remain precision-unknown after migration, alongside the existing fail-closed test for new orders against unknown-currency products.
- CircleCI `verify` passed on `849f57063353479fdc47a6c92dcfb1e8f7b4a9ab`.


### Architecture-first continuation — 2026-11-12

- Rechecked the exact branch head before continuing: `13bc68d064f1194df8fcf06813ff6a893e1836f5` had CircleCI `ci/circleci: verify = success`.
- Reconciled the PDSE consumer architecture against existing repository artifacts. Confirmed that the 15-workstream consumer registry and its pure advisory resolver already exist, but all registry entries remain `unreviewed`; the registry resolver is not the manifest-v2 package/workstream/domain binding resolver. The existing v2 field map, migration gate, dual-evaluation matrix, resolver architecture and I/O contracts remain the canonical design basis.
- Marked the simplified package-only proposal created during the initial review as superseded. Added `docs/PDSE-ARCHITECTURE-REVIEW-RECONCILIATION-20261112.md` and aligned the architecture governance queue to prevent duplicate or conflicting consumer models.
- Performed a current-head static read-model/UI audit. Confirmed: merchant sales KPI remains a cross-currency scalar sum; merchant order display still divides by 100 and fixes two digits despite the persisted order precision field; owner Budget Surplus API aggregates omit precision/release identity and owner UI derives scaling from runtime Intl. Recorded exact source paths and line ranges in `docs/PDSE-CURRENT-HEAD-MONETARY-READ-MODEL-UI-GAP-AUDIT-20261112.md`.
- These findings establish that numeric product/order snapshots are not yet propagated through read models and UI. The next safe design task is a shared DTO/formatter contract with explicit unknown provenance and exact aggregate semantics; no route-local formatter should be implemented ahead of that contract.
- Documentation-only changes in this continuation: no runtime source, manifest, schema, test, migration, financial policy, production data, payout, merge or deployment changed. No local Bun/D1 or hosted D1 result is claimed. Exact-head CircleCI for the newest documentation commit is pending at report authoring; recheck before claiming success.


### PDSE source-evidence inventory CI execution — 2026-11-12

- Added a read-only `bun run pdse:inventory` step to CircleCI verify after the full test suite and local D1 migration smoke test; the JSON output is configured for CircleCI artifact storage under `pdse/pdse-source-evidence-inventory.json`.
- Exact workflow commit: `6c428507ad7da1b470250209c7295110bf334953`.
- CircleCI `ci/circleci: verify` returned **success** for that exact commit, so the configured inventory command and artifact step completed within the successful job. The artifact URL/content has not been independently downloaded in this review.
- The inventory remains read-only evidence discovery. It does not approve consumer assignments, resolve runtime reachability, or authorize PDSE execution. All 15 registry consumers remain unreviewed.


## 2026-11-21 — Current control-branch continuation checkpoint

- **Active branch:** `docs/execution-control-index-20261120` (PR #77; base remains `docs/core-architecture-boundary-map-20261114`; draft/open/unmerged).
- **Latest source checkpoint before this report update:** `0df99c679ff32d2493bf0a11a3fa2a03129ee2e9`. The report update itself creates a new commit; its CI must be checked independently.
- **Verified work:**
  1. Corrected a stale commission test title that still described the former 1% example; the assertions already used the current 250bp and 50/20/20/10 amounts. The title now describes a 1,000 EGP gross sale producing 25 EGP commission, split 12.50 / 5 / 5 / 2.50 EGP. No calculation or policy code changed. Commit: `94745c1fbbce18f7c734aa86f3fb94422e7b0ce4`.
  2. Reconciled the stockout restock-epoch renewal design document with the implementation already present in migrations 0221/0222 and the current route API. The addendum records root/source/receiver epoch snapshots, epoch-scoped attempt uniqueness, preservation of legacy NULL epochs, receiver/source three-sale checks, and the distinct three-hop vs three-entitlement limits. Commit: `1099476ee92f2dd161aa082f397cad5bb7980d98`; a follow-up header correction clarifies that the old design-only status is superseded, commit `0df99c679ff32d2493bf0a11a3fa2a03129ee2e9`.
  3. Confirmed the populated migration test includes explicit cases for route-attempt restart after both source and receiver epochs advance, rejection of stale receiver epochs, legacy NULL-epoch preservation, same-epoch fork rejection, and fresh root-epoch renewal. The focused eligibility test also executes the lineage predicate against an in-memory SQLite fixture.
  4. Added the current architecture branch to the CircleCI Cloudflare Worker security-test allowlist in commit `29e8e291bc360391139e0e45ac7918f38ab33349`; the CircleCI app reported successful workflow runs for that commit.
  5. Corrected stale source-inventory statements about TAHAWY claim precision and merchant-only vertical attribution in earlier documentation updates recorded in PR #77.
- **CI evidence and limitation:**
  - The commission-title correction commit `94745c1fbbce18f7c734aa86f3fb94422e7b0ce4` has two CircleCI-app `verify` success statuses.
  - On stockout documentation head `1099476ee92f2dd161aa082f397cad5bb7980d98`, two CircleCI-app `verify` statuses reported success. A separate same-context failure status was posted by the repository owner account, not by the CircleCI app; its message directs the owner to a CircleCI CLI failure report. The job page requires login, so the report could not be inspected here. Do not collapse these into an unconditional combined-green claim.
  - On the latest header-correction head `0df99c679ff32d2493bf0a11a3fa2a03129ee2e9`, one CircleCI-app status reported success and a second was pending at the last check; the same separate manually authored failure status remained attached. Recheck the exact current head before declaring CI complete.
  - No local Bun test execution is claimed. The configured CircleCI verify job includes the full Bun test suite and local D1 migration smoke test; a green CI job is not hosted/production D1 acceptance.
- **Historical architecture-gate note (superseded by the owner decision recorded below):** at this earlier checkpoint, vertical registration-referral path grain had not yet been explicitly approved. The owner subsequently approved model 3 at 2026-11-21T19:08:32Z; the later implementation and verification sections below are authoritative. Do not treat this earlier pending note or the proposed final-executor-only interpretation as current.
- **Release boundary:** no production D1 migration, live order, financial ledger mutation, reserve release, payout, merge, deployment or public release occurred. PR #81 remains isolated and was not retargeted.
- **Hours:** no reliable elapsed-hours measurement is available for this checkpoint. Do not add an invented increment to the historical 312-hour baseline.
- **Next dependency-ready work:** continue the currency-definition release provenance audit and read-model/DTO propagation review; recheck exact-head CircleCI; keep the vertical path-grain writer change blocked until the owner decision is explicit.


## 2026-11-21 — Merchant dashboard lifetime sales exactness

- **Branch:** `docs/execution-control-index-20261120` (PR #77 remains draft/open/unmerged).
- **Code checkpoint:** `ba0c4775df7b5e74be7996cff0ff076d65605439`.
- **Finding:** the merchant dashboard's lifetime fulfilled-sales summary still used SQLite `SUM(total_minor)` and returned a JavaScript number. A sum of individually safe order amounts can exceed `Number.MAX_SAFE_INTEGER` and lose exactness.
- **Implemented:** the dashboard now captures a bounded maximum order rowid, pages fulfilled order amounts as decimal text, and aggregates with BigInt by currency and stored minor-unit precision. It returns an exact decimal string and only exposes a numeric projection when safe. The UI formats the exact amount without converting it through Number.
- **Regression coverage added:** SQLite-backed fixture with two orders at `Number.MAX_SAFE_INTEGER` plus another fulfilled order; exact expected aggregate `18014398509511982`; tests for currency/precision separation, unknown precision, malformed values, and exact locale formatting.
- **Documentation:** updated `SWENETR-FINANCIAL-READ-MODEL-CURRENCY-AND-DTO-CLOSURE-20261118.md` to close the earlier merchant-dashboard contact-field over-return finding and record exact Budget Surplus aggregation plus the remaining release-ID grouping gap.
- **CI:** exact code/test head `ba0c4775df7b5e74be7996cff0ff076d65605439` reports combined `ci/circleci: verify = success` and two CircleCI-app success statuses. A separate same-context failure status was posted by the repository owner account; the CircleCI job page requires login, so that separate report could not be inspected. Do not treat that manual status as a CircleCI-app test failure or describe the overall status without this caveat.
- **Verification boundary:** no local Bun run is claimed. No production D1, order, commission, ledger, reserve, payout, migration, merge, deployment or public release occurred. Currency-definition release IDs remain absent from the sales grouping key.
- **Hours:** no reliable elapsed-hours measurement is available; do not invent an increment over the historical 312-hour baseline.


## 2026-11-21 — Owner decision applied to vertical referral allocation

- **Branch:** docs/execution-control-index-20261120 (PR #77 remains draft/open/unmerged).
- **Owner decision:** approved model 3. Split the vertical registration-tree pool equally across distinct source/referring merchants in the verified stockout route first, then distribute each merchant's own share inside its independent merchant-only registration ancestry using root-to-leaf weights 1:2:4:8… . The vertical cohort is independent of the horizontal three-entitlement cap; horizontal reward eligibility remains separate.
- **Boundary rules recorded:** terminal executor excluded unless it sourced an earlier hop; ordinary no-stockout sale uses the fulfilled seller as the sole vertical subject; a participant without active ancestry retains its first-stage slice in referral Budget Surplus; no redistribution across trees; customers remain excluded.
- **Implementation:** updated the pure referral settlement planner to accept a separate verified vertical participant cohort; updated the writer to derive that cohort from verified route source roles or the seller when no route exists; revised planner tests for two-stage split, independent paths, missing ancestry, no-route seller fallback, horizontal-cap independence, minor-unit remainder and terminal-executor exclusion. Relevant final source/test commits: planner `266970b4ab79f057b3386818bdd2ec694503ddf2`, writer `8255c0cc3ad0444631a93ea8246865ee020f3aa0`, planner tests `f6e7dff93c3f35270868d5812c63c741ff8f13d9`.
- **Architecture records:** updated the vertical writer review, execution-control index, Master Plan and PR #77 description. No migration/schema change was required by this allocation-grain decision.
- **Verification:** tests are authored but not yet executed locally. CircleCI had not reported a status for the latest test commit when checked; subsequent documentation commits also require exact-head status recheck. Do not claim CI success until the exact final PR head is checked. No local Bun, hosted/production D1, payout, reserve release, production write, merge or deployment is claimed.
- **Hours:** no reliable elapsed-hours measurement is available; no increment is added to the historical 312-hour baseline.


### Exact-head CI result — vertical referral allocation update (2026-11-21)

- Supersedes the pending-status note in the preceding vertical-referral checkpoint: exact PR #77 head `573130614c4a8afbeb72fd0fe86a06e67907a683` reports `ci/circleci: verify = success`.
- The CircleCI config at that exact ref includes the complete `bun run test` suite (no selective skipping), `bun run test:d1:local`, lint, typecheck, UI contract checks and production build. The approved planner/writer changes and their regression tests are included in that exact commit.
- No local Bun run is claimed. CI's local D1 emulator does not establish hosted/production D1 acceptance. No migration, production financial write, reserve release, payout, merge or deployment occurred.


## 2026-11-21 — Durable restock event guard regression coverage

- Added a SQLite migration-level test in `tests/stockout-referral-routes-migration.test.ts` for `product_inventory_restock_events`.
- Coverage now explicitly checks merchant actor binding, current-stock snapshot matching, exact next restock epoch, zero-to-positive epoch start, same-epoch positive-stock replenishment, trigger-applied product stock, and append-only/no-update event history.
- The test is committed in the current architecture branch. CircleCI status at this checkpoint is pending; local Bun tests were not run.
- No migration, production data, commission policy, settlement behavior, deployment, or publication changed.
- Progress hours: no new measured hours recorded.


### Exact-head CI result — restock-event regression (2026-11-21)

- The new SQLite migration-level restock-event guard regression is included in PR #77 head `3f0d67fe2261a82e59937fbea10988d7ab114ab7`.
- Exact current-head GitHub status: `ci/circleci: verify = success`. The configured verify job runs the full `bun run test` suite, local D1 migration smoke, lint, typecheck, UI/adaptation checks and build.
- This supersedes the earlier pending-status note for the test checkpoint. No local Bun execution is claimed; CircleCI's local D1 emulator is not hosted/production D1 acceptance.
- PR #77 remains Draft/Open/Unmerged. No production migration, ledger write, reserve release, payout, merge, deployment or publication occurred.


## 2026-11-21 — Merchant dashboard exact-total pagination regression

- Added a 501-row mock regression in `tests/merchant-dashboard-queries.test.ts` to cross the 500-row page boundary.
- The test asserts both bounded page calls use the same captured rowid ceiling and that the final exact EGP total includes all 501 rows (`507` minor units).
- Exact source/test commit `04303c38848ac6b41d825176333940dbcdf729ec`: `ci/circleci: verify = success`.
- No query semantics, production data, currency definition or financial writer changed. No local Bun execution or hosted/production D1 acceptance is claimed.
