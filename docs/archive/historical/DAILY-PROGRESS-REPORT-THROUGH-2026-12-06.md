> **ARCHIVED — 2026-12-07.** This is the cumulative dated progress history through the last entry in the file. It is retained verbatim for provenance and must not be used as a current status source.
> Current status and next actions are maintained in `docs/EXECUTION-REGISTER.md`, `docs/ERROR-TRIAGE.md`, and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`.

---

# SWENETR — Daily Progress Report

**Purpose:** Give the owner a reproducible view of real progress without overstating implementation, test coverage or production readiness. Update this report daily and retain dated reports in this file or append a dated snapshot below.



> **Current commission policy supersession — 2026-11-21:** Any 1% references in the dated progress entries below record historical implementation/test snapshots only. They are not current policy or instructions for future transactions. The active rate is 2.5% of gross sale value with the approved 50/20/20/10 split, applied only when SWENETR is explicitly launched and qualifying transactions begin. No qualifying sales/completed transactions have occurred, no commission has been collected, and no historical restatement is due. No pre-launch commission, reserve, receivable, buyer price difference, or project charge may be created. Do not rewrite historical progress entries; use the current Master Project Plan and Commission Policy as controlling instructions.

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


## 2026-10-29 — referral settlement review checkpoint (follow-up)

- Rechecked exact-SHA CircleCI combined statuses: PR #37 head `57e05679c9c6d40fe1059cdfda0d088a985c08df` = **success** (https://app.circleci.com/workflow/23cce0a6-4a7b-40d2-bcd0-957188934709/job/5185704f-81ca-4546-917c-9b21b18aadf3); PR #40 head `955f564dc3614af8a27493b005463d8d7f01a274` = **success** (https://app.circleci.com/workflow/47ac6bd0-4932-4ab2-91f2-f1d0a5bfaae6/job/3d8183c1-5f88-4fc7-8d58-e26e391afb1e); PR #41 head `7952d326081c9557d44128cd5e77b2a6570d47a2` = **success** (https://app.circleci.com/workflow/63de9b5d-cbc2-48f9-be4a-712c1e4f48f4/job/be36c928-c491-4114-9964-34f9fbb353e2). PR #39 head `69ce3222450f4edc9c8d468b2a00a4a5c8177f51` remains **failure** (https://circleci.com/gh/ismaileltahawy2/SWENETR/2609); accessible status data does not expose its failure log, so root cause remains unknown.
- Compared PR #39 and #40 patches: PR #39 adds `datetime(NEW.committed_at) IS NULL` to the settlement header guard and an invalid-timestamp assertion against a row already committed; PR #40 adds the stronger invalid timestamp attempt on the actual `preparing` → `committed` transition and asserts the row stays `preparing`. PR #40 passing is evidence for its own head, not a claim that PR #39's separate status is green.
- Re-read `src/lib/commerce/referral-settlement-plan.ts`, its tests, and `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md`: the planner is pure/deterministic and checks exact component/aggregate conservation, but it does not write to the database. Existing route-to-order evidence is implemented; complete settlement writer, atomic D1 reclassification, duplicate-request replay, concurrent settlement exclusion, and reversal compensation remain separate acceptance gates.
- Owner decision still required before production attribution: who receives the transaction-referral 20% when a stockout reroute completes the order (original merchant, fulfilling merchant, or a defined split). No default is inferred.
- No local tests were run during this review; no payout, live financial movement, merge, or deployment was performed. Treat this checkpoint as source/status review only.


## 2026-10-29 — PR #42 timestamp guard exact-SHA verification

- Polled the combined GitHub commit status for PR #42's latest head `76d7017ae7bf2487e46662c845a0b535f8ce3ade`: CircleCI `ci/circleci: verify` is now **success**: https://app.circleci.com/workflow/b282f66e-3d77-4a70-8a19-98ac4e0d9796/job/e7533392-e3eb-44a5-a41d-6ed4a0ad9f9c.
- The previously failing explicit trigger-list assertion remains reverted; the latest successful head still includes the canonical timestamp guard and regression assertion for SQLite-normalized impossible date `2026-02-30 00:00:00`. The earlier CI failure cause remains unknown because its job logs were inaccessible; do not attribute a cause without logs.
- PR #42 remains a draft/open stacked PR dependent on PR #40; it has not been merged. This verifies only its configured CircleCI check, not a local Bun test run, the full settlement writer, production D1, payout, or deployment.
- Next work remains constrained by the unresolved owner policy for the 20% transaction-referral beneficiary on stockout-rerouted orders. Continue policy-neutral review/testing only; do not enable the runtime settlement writer or payout before that decision and Worker/D1 atomicity/idempotency/reversal gates are resolved.
- No additional work hours are asserted in this entry; the historical 312-hour baseline is unchanged.


## 2026-10-29 — timestamp PR status reconciliation

- Confirmed current exact-SHA CircleCI status for PR #42 head `76d7017ae7bf2487e46662c845a0b535f8ce3ade` is **success**: https://app.circleci.com/workflow/45b373a3-579c-4124-8a77-53dca7e864fc/job/cfb0c1ef-64d6-4918-af1a-73117e2842f6. The PR description and this report were updated to remove the stale pending label. PR #42 remains draft/open and unmerged.
- A fresh combined-status poll for PR #40 head `955f564dc3614af8a27493b005463d8d7f01a274` now reports **failure**: https://circleci.com/gh/ismaileltahawy2/SWENETR/2622, despite an earlier successful result recorded above. The available status payload does not identify the failing step. PR #40's description was corrected to state the conflicting status history and unknown cause; do not guess why it failed.
- Exact-SHA status sweep: PR #36 head `1db4daf3b52ea085d74f35494758633a84c343c4` = success; PR #37 `57e05679c9c6d40fe1059cdfda0d088a985c08df` = success; PR #38 `898d0f48525446e56166f11e93475bc62561b395` = success; PR #41 `7952d326081c9557d44128cd5e77b2a6570d47a2` = success; PR #42 latest `76d7017ae7bf2487e46662c845a0b535f8ce3ade` = success. These are branch-specific CI statuses, not merge approvals or full-project verification.
- No local Bun suite was run. No PR was merged, no payout/live money movement was enabled, and no deployment occurred. No new work-hour amount is asserted; the historical 312-hour baseline remains unchanged.


## 2026-10-29 — tighten canonical settlement timestamp format

- Follow-up review of PR #42 found the prior timestamp condition compared `datetime(NEW.committed_at)` with only the first 19 characters. That could accept parseable fractional-second suffixes, despite the stated exact canonical timestamp contract.
- Updated PR #42 migration to require length exactly 19 and require SQLite `datetime()` output to equal the full supplied value. Added a regression assertion rejecting `2026-10-29 00:00:00.123` and checking the settlement remains `preparing`. Current PR head: `94c95a369424aeba7cd321bdc7c1304f4a76d6fc`.
- Focused independent in-memory SQLite simulation rejected impossible date `2026-02-30 00:00:00`, fractional seconds, malformed text, and ISO separator, while accepting the exact canonical form. This is not a full migration/Bun test.
- Current head's CircleCI check reports **failure**: https://circleci.com/gh/ismaileltahawy2/SWENETR/2630. Failure logs require login; exact cause remains unknown. PR #42 description has been corrected to show the current failure and evidence boundary. Do not call this change verified until CI failure is diagnosed and a passing run is recorded.
- PR #39 and #40 also have latest observed failing status results with inaccessible logs; no cause is inferred. No PR merged, no payout or settlement writer enabled, and no deployment occurred. No new hours claimed; historical 312-hour baseline unchanged.


## 2026-10-29 — canonical timestamp follow-up CI refresh

- Fresh exact-SHA combined-status polls now report CircleCI **success** for PR #42 head `94c95a369424aeba7cd321bdc7c1304f4a76d6fc`: https://app.circleci.com/workflow/cef57de0-692d-4181-b7c6-fc4113174224/job/7a229dfc-a215-492e-869b-e5be4e2e90f4. An earlier poll had reported failure for this same SHA; the inconsistent status history is preserved rather than erased. PR #42 description has been updated with the fresh result.
- The progress-report documentation commit `6d7776b1a598a88a6881489a1108c10ec58b31fa` also now reports CircleCI **success**: https://app.circleci.com/workflow/390ea032-e9fa-4fb0-929f-5e0dd5adc658/job/dfbdbc0d-5570-4c2a-98d7-9b75d2cd0727.
- The timestamp trigger and regression test now enforce exact 19-character canonical values, including rejection of fractional-second suffixes. Evidence remains configured CI plus a focused in-memory SQLite trigger simulation; no local Bun suite is claimed.
- PR #39/#40 statuses remain separately reported as failing in the latest recorded check, with inaccessible logs and unknown root cause. PR #42 remains draft/open and unmerged; no payout, live settlement writer, or deployment occurred. No new hours claimed.


## 2026-11-08 — TAHAWY-only V3 referral hold ledger (owner approved)

- **Owner decision:** approved a dedicated append-only TAHAWY hold ledger, separate from the cash reserve ledger. No fabricated minor unit, FX conversion, payout, or cash-reserve substitution is allowed.
- **Branch:** `fix/commission-reserve-terminal-states`
- **Latest code/documentation commit at this checkpoint:** `09329c50bda7a01f04d93318d075ef7df559346e`
- **Implemented in source:** migration 0177 creates TAHAWY hold headers and source-specific hold lines; SQL guards bind each hold to the exact V3 enrollment, fulfilled order, evidence snapshot/hash, and allocation. Positive vertical/horizontal TAHAWY pools require one exact line each; zero pools require none. Held facts are append-only and the held transition requires a canonical timestamp.
- **Implemented in source:** V3 enrollment writer now accepts cashless allocations only when at least one TAHAWY source pool is positive. The dedicated hold writer persists the TAHAWY-only hold and lines in one D1 batch and resolves exact retries/lost acknowledgements by readback.
- **Regression coverage added:** cashless TAHAWY enrollment through the writer and direct SQL; exact two-source hold persistence; retry idempotency; no cash reserve creation; immutable header and append-only line protections. The local D1 smoke script checks the new tables and triggers.
- **CI:** CircleCI `ci/circleci: verify` for exact head `09329c50bda7a01f04d93318d075ef7df559346e` was **pending** at the time of this entry: https://app.circleci.com/workflow/eceaee20-6a75-4503-be18-6b29aca280d5/job/919214c5-5461-4aed-8f01-98a15beb52f2. Do not mark the tests as passing until this exact head reports success.
- **Scope at this checkpoint:** TAHAWY-only hold persistence was implemented first; a follow-up increment now links the independent hold to cash-backed mixed-unit V3 settlements in the same D1 batch. TAHAWY claim/reversal linkage, hosted D1 concurrency, and production configuration remain open. No V3 activation, claim, payout, conversion, or cash release is authorized. V2 remains the default.
- **Evidence boundary:** code and regression tests have been committed; CircleCI was pending. No local Bun run, hosted D1 test, production migration, payout, merge, or deployment is claimed.
- **Hours:** no measured elapsed-hours figure is available; do not add an invented increment to the historical 312-hour baseline.


## 2026-11-08 — mixed-unit V3 settlement linked to independent TAHAWY hold

- **Latest code/documentation commit:** `ccb340166dc02014db77381fadc46c98e5057bcb` (branch `fix/commission-reserve-terminal-states`).
- **Implemented in source:** migration 0178 adds nullable `tahawy_hold_id` to cash-backed V3 settlement headers. A database trigger requires the exact held TAHAWY ledger record whenever either TAHAWY source pool is positive and rejects a hold reference when both TAHAWY pools are zero.
- **Implemented in source:** mixed-unit settlement persistence now inserts the TAHAWY hold header, source-specific lines, and held transition before the settlement header within the same D1 batch. The settlement references the hold, and readback verifies the hold identity, evidence hash, source amounts, and exact lines. The cash reserve and TAHAWY hold remain separate records.
- **Regression coverage added:** a mixed-unit test checks the committed settlement's hold reference and the independent held source pools. Existing TAHAWY-only tests continue to exercise the cashless hold path. The local D1 smoke test checks the new settlement column and hold-reference triggers.
- **CI:** exact-head CircleCI status must be refreshed for this latest commit before tests can be marked passing. No local Bun execution is claimed.
- **Remaining:** TAHAWY-only claim/disposition lines and claim/reversal linkage; complete hosted D1 concurrency/adapter-faithful validation; production configuration. No payout or conversion behavior is introduced.
- **Hours:** no measured elapsed-hours figure is available; historical 312-hour baseline remains unchanged.


## 2026-11-08 — TAHAWY hold implementation verification

- **Verified code/test head:** `90b0a029af13c7fdf17916a8a4c77d4207e30e92`.
- **CircleCI:** `ci/circleci: verify = success` for that exact SHA: https://app.circleci.com/workflow/673cc9dd-b114-4332-ae0a-ca7d8c404212/job/cdbf835a-193e-4f4f-87ef-904764761c0a.
- The passing configured workflow includes the full Bun test suite, local Wrangler D1 migrations/smoke checks, and the configured Worker/build checks. This is not a claim of hosted D1, production, or live financial verification.
- **Failure history preserved:** the earlier docs/code head `88c46d015c34986b9460e0e2689318cc24dffdde` reported CircleCI failure (run #6339). The accessible status did not expose its failing step/log, so the root cause remains unknown. Subsequent source hardening and additional SQL regressions passed on `90b0a029...`; do not retrospectively claim the earlier failure's exact cause.
- **Verified scope:** TAHAWY-only holds are persisted separately with exact source lines and idempotent readback; cash-backed mixed-unit settlements create and reference the TAHAWY hold in the same atomic batch; direct SQL cannot commit an incomplete hold; cash reserve and TAHAWY hold remain distinct.
- **Still not verified/implemented:** TAHAWY-only beneficiary disposition/settlement lines, claim/reversal linkage and any release authorization; hosted D1 concurrency/isolation; production-generated Worker configuration; legal/accounting readiness. V3 remains opt-in and V2 default. No payout, FX conversion, live cash movement, production migration, merge, or deployment.
- **Hours:** no measured elapsed-hours figure is available; historical 312-hour baseline remains unchanged.


## 2026-11-08 — independent TAHAWY hold required for V3 aggregation claims

- **Migration 0179:** replaced the V3 TAHAWY aggregation reserve-conservation guard. A claim from a V3 settlement line now requires the linked settlement's exact TAHAWY hold to be in held state, to match enrollment/evidence/allocation/order/policy and both source pools, and to contain the exact hold line for the line's TAHAWY source mechanism. The existing exact held cash-reserve conservation check remains in force.
- **Reversal linkage:** existing append-only reversal rules remain bound to the original claim and exact source identity/amount/currency precision/FX metadata/policy/choice timestamp. Because the claim points to the immutable V3 settlement line, which points to the immutable settlement and hold, the hold identity is preserved transitively through compensation. No reserve or hold is released by this operation.
- **Regression coverage:** the V3 aggregation-source tests now reject a claim if the hold is preparing, its source amount or mechanism differs, its allocation/order differs, or its source line is missing. The test fixture models the settlement → hold → source-line relation.
- **CircleCI:** `ci/circleci: verify` passed on exact code/test head `dff9fe8a84d0cef5aaa776fba0a1b18065d832b3`: https://app.circleci.com/workflow/b7ba5b6f-6355-4d20-af82-ed73f25720ad/job/598fa327-fe30-438a-aeab-c2964298c97f.
- **Remaining limitation:** cashless TAHAWY-only holds are reserved and immutable but do not yet have their own beneficiary settlement-line/claim route. Mixed cash+TAHAWY settlement claims are now linked to both independent holds. No payout, FX conversion, or live-currency transfer is authorized.
- **Verification boundary:** CircleCI's configured full test suite and local Wrangler D1 smoke test passed. Hosted D1 concurrency/isolation, production configuration, and legal/accounting readiness remain unverified. V3 remains opt-in; V2 remains default.
- **Hours:** no measured elapsed-hours figure is available; historical 312-hour baseline remains unchanged.


## 2026-11-08 — TAHAWY hold concurrency and cashless-boundary verification

- Added concurrent same-allocation TAHAWY-only hold-writer coverage. Two same-key writers must converge on one held header and exactly two source lines, with one initial write and one verified replay.
- Added a fail-closed boundary test proving the cashless-only hold writer refuses mixed cash/TAHAWY pools; those must use the atomic mixed-unit settlement writer so the cash reserve and TAHAWY hold are linked together rather than double-reserved.
- **CircleCI:** `ci/circleci: verify` passed on exact code/test head `886b966aea680b7abcbf7980d2590ae87a0ca45c`: https://app.circleci.com/workflow/ed2ed91e-f487-41e7-b14b-843aa6036dab/job/6c036f8d-05af-43ad-9c02-208297022201.
- Verification includes the configured full test suite and local Wrangler D1 migration smoke/re-apply checks. Hosted D1 concurrency and production remain unverified; the test is SQLite-backed concurrency coverage, not remote D1 evidence.
- TAHAWY-only beneficiary settlement/claim lines remain a separate unimplemented stage. The current cashless hold does not authorize or create a reward payout, live-currency transfer, FX conversion, or token issuance.
- **Hours:** no measured elapsed-hours figure is available; historical 312-hour baseline remains unchanged.


## 2026-11-08 — CI status reconciliation after documentation update

- The source/test head `886b966aea680b7abcbf7980d2590ae87a0ca45c` remains CircleCI-successful.
- A later documentation-only commit `4d5eb0edcf068a6bf1bce95275595777d5af7c65` reports CircleCI failure (run #6352). The available GitHub status does not expose the failed step or logs, so its cause is unknown and must not be attributed to the source changes or dismissed as a flake.
- No source files changed between those two heads. Keep the successful code/test SHA distinct from the later documentation SHA in any verification statement. The current branch-head check is not green until a subsequent exact head passes.


## 2026-11-08 — cashless TAHAWY-only V3 settlement and claim path

- **Verified code/test/RPC head:** `fb096b73704ea2eb346263faa832f2025f18b8f5`, branch `fix/commission-reserve-terminal-states`.
- **CircleCI:** `ci/circleci: verify = success` for that exact head: https://app.circleci.com/workflow/110cc0b0-1254-46d1-bc2c-8aa81047d0ff/job/69be85d0-c0fa-4fd1-9bd8-c8c701615f2d.
- **Migration 0180:** added the separate TAHAWY-only settlement header, source-attributed lines, and complete-pool transfer facts; expanded the existing aggregation book source contract for cashless V3 beneficiary lines.
- **Fulfillment:** enrollment and atomic V3 fulfillment now permit positive TAHAWY source pools with both cash minor-unit pools at zero. The terminal invariant requires no cash referral reserve in this case. Mixed-unit cash-backed settlement behavior remains separate and unchanged.
- **Owner preparation:** the existing owner-only preparation endpoint now routes cashless allocations through the TAHAWY-only settlement writer, which persists evidence-bound lines and transfer provenance, enforces exact arbitrary-precision source-pool conservation in SQL, and verifies idempotent readback.
- **Beneficiary claim:** the existing account aggregation endpoint can claim the exact cashless reward line, storing zero minor units and the original source currency. SQL rejects a wrong account, amount, source line, missing/unheld hold, non-committed settlement, or unfulfilled order. Exact reversal compensation remains mandatory.
- **End-to-end local Worker RPC:** added a one-minor-unit EGP order whose rounded cash commission is zero while the exact TAHAWY commission remains positive. The harness fulfilled it through the real opt-in Worker RPC, prepared the cashless settlement as owner, claimed as the beneficiary, verified replay, rejected cross-account access, and confirmed no referral cash reserve was created.
- **Verification boundary:** full configured Bun suite, local Wrangler D1 migration/smoke checks, and local Worker RPC security harness passed in CircleCI. This does not prove hosted D1 concurrency/isolation, production-generated Worker configuration, or legal/accounting readiness.
- **Still blocked:** hosted D1 concurrency/isolation, production binding default-off inspection, populated-history migration/replay/rollback rehearsal, and explicit release approval. V3 remains opt-in; V2 remains default. No payout, FX conversion, live-currency movement, reserve release, SWENETR issuance, merge, or deployment.
- **Hours:** no measured elapsed-hours figure is available; historical 312-hour baseline remains unchanged.


## 2026-11-08 — historical TAHAWY migration preservation extended

- Extended the populated migration fixture for the TAHAWY aggregation book rebuild. The fixture now seeds a legacy non-EGP referral claim plus its exact reversal and a populated historical FX snapshot before the later migrations execute.
- The regression compares the complete historical book rows before/after migrations 0171, 0175, 0177, 0179 and 0180; checks FX snapshot/rule/provider/effective-time/context preservation, reversal linkage and confirmation timestamp, and `PRAGMA foreign_key_check`.
- Exact test commit `97f901fd35dff568c0979399906f0d90e3f50969`: CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/f47026ee-23b5-4882-89db-2d107c720f12/job/c2886b3c-c322-465d-a2e8-ae807629e40a.
- The first fixture iteration failed because the Association source was missing its matching source-pool amount record; that approach was replaced with a simpler historical referral source fixture. The final test head passed.
- Evidence remains synthetic populated SQLite and CI only, not hosted/production D1 or rollback rehearsal.
- **Hours:** no measured elapsed-hours figure available; historical 312-hour baseline unchanged.


## 2026-11-08 — horizontal stockout entitlement and restock RPC verification

- Confirmed the persisted horizontal stockout entitlement path is implemented, not merely a pure evaluator: migrations 0162–0164 create stockout episodes, append-only restock events, and immutable per-merchant eligibility/entitlement decisions with SQL guards.
- Added an authenticated Worker RPC regression for `restockMerchantProduct`: owner restock succeeds, exact replay is idempotent, changed quantity under the same idempotency key is rejected, and a different merchant cannot restock the listing. The test also verifies the exact stockout episode is closed and only one restock event exists.
- Verified the broader rule chain: three prior fulfilled sales for the exact canonical product; aggregate stock across the merchant's listings; up to three entitlement reservations during an open stockout episode; cancellation stock restoration does not reset the counter; explicit replenishment closes the episode; next stockout begins a new episode. The separate three-route-attempt limit is not reused as the commission entitlement counter.
- Exact code/test/RPC head `d8540df935b65752801bb4d5e6b0bb90ad847e85`: CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/de17771a-13a9-417e-9137-2ff92e4958a0/job/9b30d3e2-c3bf-4060-bcb4-830e20563cde.
- Verification is full configured Bun tests, local Wrangler D1 migration/smoke, Cloudflare Worker build/diagnostics and local Worker RPC; hosted D1 concurrency/isolation and production behavior remain unverified.
- **Hours:** no measured elapsed-hours figure available; historical 312-hour baseline unchanged.


## 2026-11-08 — stockout entitlement slot uniqueness

- Added a migration-level regression for the unique `(stockout_episode_id, entitlement_sequence)` invariant: two different orders cannot reserve the same episode slot. The test confirms the second insert is rejected and the first row remains unchanged.
- Exact test head `065a79f76d08bb12f11ed6156478685fea4540ee`: CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/4d17705f-cb51-497a-b28e-f99570c81fb6/job/32a2f0ce-29e5-48f4-aed1-ebd7ff8870bb.
- This is a SQLite schema-invariant test, not proof of hosted D1 concurrent transaction behavior.


## 2026-11-08 — concurrent restock idempotency race fixed

- The new concurrent Worker RPC test exposed a real idempotency edge case: the losing identical request could affect zero rows without throwing and was incorrectly reported as failed despite the winning request having committed.
- Updated `restockMerchantProduct` to read back the exact idempotency event when a batch returns zero affected rows; exact concurrent replay now returns the existing event as `repeated: true`.
- The local Worker RPC test now sends two identical restock calls concurrently, then tests exact replay, changed-payload rejection and cross-merchant denial. It verifies stock increased once, one event exists, and the exact stockout episode closed.
- Exact code/test/RPC head `cf167ebf9694f3637a021fe5f218dbbca4f4d1a8`: CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/8f8ee02a-e94d-47d8-87d4-52c845ffcc7b/job/b03d33a8-d2db-4114-ab50-fdd62e4fd0d9.
- This remains local Worker/D1-emulator evidence; hosted D1 concurrency/isolation is not established.


## 2026-11-08 — horizontal entitlement verified through Worker fulfillment

- Extended the real local Worker RPC stockout flow through A→B order fulfillment. The test now verifies the persisted horizontal decision for merchant A: exactly three prior fulfilled sales of the canonical product, open stockout episode, entitlement count-before 0, sequence 1, eligible result. The final executing merchant B is excluded from the horizontal entitlement rows.
- Exact code/test/RPC head `d4b725ddd01f966bddb36c08681a78c4d9798e8d`: CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/d7c1c17d-b965-4c6e-a841-0efe0185e3af/job/4fcdcece-bf06-4b44-adcf-8fda8ffbb378.
- This confirms local Worker fulfillment-time persistence, not hosted D1 concurrent sequence reservation or the complete three-slot/fourth-attempt flow.


## 2026-11-08 — complete three-slot horizontal entitlement sequence verified

- Extended the local Worker RPC test to fulfill repeated A→B→C orders and assert the persisted per-merchant entitlement ledger after each order.
- Merchant A and merchant B now each prove independent slots 1, 2 and 3 within their own stockout episodes. The fourth attempt for each merchant is recorded ineligible as `post_stockout_allowance_exhausted`. The final executing merchant C is excluded throughout. Routed orders remain fulfillable after the allowance is exhausted; no fourth horizontal entitlement is created.
- Exact code/test/RPC head `2c248d10a30ceb07560c93e49c767fb8fe487886`: CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/77f08652-bf40-4412-9ba6-90de2bf10289/job/4d39d10b-f7ca-4db1-8c8a-470798dac650.
- This is end-to-end local Worker/D1-emulator evidence, not hosted D1 concurrency/isolation or production verification.


## 2026-11-08 — allowance exhaustion verified after V2 materialization

- Moved the three-slot/fourth-attempt sequence test after the existing V2 owner settlement materialization path, so the test now covers fulfillment reservations, held reward materialization, and subsequent exhausted attempts in one local Worker run.
- Verified merchant A's fourth attempt is rejected while merchant B receives its third, followed by rejection of both merchants' fourth attempts. Positive stock restored without a restock event does not close the open episode or reset its counter.
- Exact code/test/RPC head `6f55e9632cf6ba25ae07a0b8867bdb192b02d187`: CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/8da9e2b3-3a17-490f-a1fb-470b04e35e69/job/0d7f5966-dfbb-46d8-85e9-6959d784de8c.


## 2026-11-08 — isolated read-only CBE provider added

- Implemented `fetchCbeOfficialRates` as a read-only provider primitive. It performs one direct HTTPS GET to the official CBE rates page, validates each redirect manually before following it (same official HTTPS host only, maximum three), verifies the final URL, HTTP 200, HTML/UTF-8, a 1 MiB streamed body limit, raw-response SHA-256, strict parser output, and the explicit freshness policy.
- Added tests for transport/origin/redirect controls, response-size and encoding limits, parser failure, stale data, server-clock-derived UTC retrieval timestamp and Cairo date, and mandatory freshness threshold. The adapter has no database or cache dependency and is not connected to product/order/runtime display.
- Exact code/test head `1b9e5c5fa1e2c892470b7fdeb20731376fae5ef2`: CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/d584451b-fc78-4b93-87ce-767f7233f304/job/43602104-2a07-4859-832f-b564c9a142de.
- Owner freshness threshold and weekend/holiday policy remain open. No FX conversion is served and no financial ledger is touched.


## 2026-11-08 — CBE rate-side direction encoded

- Added a pure display-only selector for the previously approved rate-side direction: foreign currency→EGP selects the CBE bank-buy rate; EGP→foreign currency selects the bank-sell rate. The helper preserves quote denomination (including JPY per 100 units) and does not calculate or settle an amount.
- Added tests for both directions and quote units. Foreign-to-foreign cross rates remain out of scope.
- Exact code/test head `f2c4ab8626266bc987ed8d5a93d410ecabd53617`: CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/93b15851-e0be-4a4c-ac2b-4430b9d23d64/job/d25aa110-4595-4b62-8322-4a4d549b2120.


## 2026-11-08 — CBE parser malformed numeric-entity hardening

- Hardened HTML numeric-entity decoding so malformed Unicode scalar values (zero, surrogate code points, and values above U+10FFFF) are replaced safely rather than allowing a remote CBE page to throw a raw `RangeError`.
- Added parser regressions for malformed decimal and hexadecimal entities, plus positive controls proving valid decimal and hexadecimal entities still decode in currency labels.
- Exact implementation commit `0028ccfee9db1d81552828d05554716dadee1296`: CircleCI passed.
- Exact final parser test commit `45fcec05e691677a20417c02a5bc21c13bf34482`: CircleCI passed.
- Execution-register documentation commit `0dc6ed7056dc5a97b37f5d68a8dab5d400dae264`: CircleCI passed.
- Scope remains isolated to the read-only parser. No rate freshness policy, product-price conversion, order snapshot rewrite, checkout integration, or financial ledger movement was enabled.
- **Hours:** no measured elapsed-hours figure available; historical 312-hour baseline unchanged.


## 2026-11-08 — Referral settlement idempotency regression

- Added a migration-backed SQLite regression proving a duplicate referral-settlement idempotency key cannot create a second settlement row or rewrite the first attempt's snapshot.
- Exact test commit `09f7863d319fec1a327f145f0494d26038209a1a`: CircleCI `ci/circleci: verify` passed (workflow `4b656682-67c6-456c-89b0-2699879a2c83`, job `74307039-d4e6-451a-ac18-71875743aad1`).
- Scope remains database-level duplicate prevention; no payout writer or live release path was introduced.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.


## 2026-11-08 — Commission allocation replay protection regression

- Added a migration-backed SQLite test that replays commission allocation creation for an already allocated order using a new allocation ID and the same idempotency key.
- The duplicate write is rejected; the original allocation row remains the only allocation for that order, with its original amount and idempotency key intact.
- Exact test commit `7f69655cea9a16c9989691532654265315c72fa5`: CircleCI `ci/circleci: verify` passed (workflow `1e321706-b2e0-4c9b-b2f4-657b417c236a`, job `04cbf17f-50d0-45bd-9ba0-d20c2176aec9`).
- This is database-level regression coverage, not a concurrency proof or an activated payout flow.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.


## 2026-11-08 — Held referral reserve conservation positive-path regression

- Added a positive-path migration-backed SQLite test with a fulfilled V2 allocation and the full 4-minor-unit held referral reserve.
- The test reclassifies 2 minor units to each exact referral component, creates the matching 4-unit Budget Surplus destination, commits the settlement, and verifies the reserve view reports 4 gross / 4 consumed / 0 pending.
- Exact test commit `40054e1d53cd048beb9518326734e74ab1b14a29`: CircleCI `ci/circleci: verify` passed (workflow `b902f1b1-00d4-42ba-80e8-ae2f3840f82e`, job `708e8945-4dc5-42cd-ba85-c559bbe940e0`).
- No payout writer, live release, or hosted database mutation was introduced.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.


## 2026-11-08 — Referral reserve incomplete-settlement rollback regression

- Added a transaction rollback test that stages one valid component reclassification and matching Budget Surplus destination, then attempts to commit while the other referral component remains unaccounted for.
- The commit is rejected; the transaction removes both staged rows, keeps the settlement in `preparing`, and restores the reserve balance view to 4 gross / 0 consumed / 0 pending.
- Exact test commit `14f74ae7af7ad5419bd68804e1e9072ef690bf7d`: CircleCI `ci/circleci: verify` passed (workflow `99461643-1f91-4a2d-a726-0976bf27abcf`, job `c7828482-ebb8-43af-8285-7bb54066c7d3`).
- Hosted D1 behavior and any live payout/release flow remain out of scope.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.


## 2026-11-08 — Reserve reclassification idempotency replay guard

- Added a SQLite regression for a repeated reserve-reclassification idempotency key carrying a changed row ID and destination ID.
- The duplicate attempt is rejected, the original immutable reclassification remains the only row, and the reserve balance is unchanged at 4 gross / 0 consumed / 0 pending.
- Test commit `e217349c673ee4b18456526b866931321d0225ee`: CircleCI `ci/circleci: verify` passed (workflow `bacb72e0-16fe-45ed-907b-f50d82a60c72`, job `f3677493-c5fd-457c-af44-509f4fd6979f`).
- Execution-register update commit: `c15e317bda1f0184fc3489a156fc270a93a905f2`.
- No Hosted D1 write, payout writer, or live financial release was enabled.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.


## 2026-11-08 — Referral reserve destination-write rollback

- Added a regression for a destination ledger write whose amount differs from its exact predeclared reserve reclassification.
- The database rejects the mismatched Budget Surplus amount; the enclosing SQLite transaction leaves no reclassification or surplus row, keeps the settlement in `preparing`, and preserves the reserve balance (4 gross / 0 consumed / 0 pending).
- Test commit `81abbc0e71995505c106f9ff17f4529f67102c1a`: CircleCI `ci/circleci: verify` passed (workflow `b37217c9-d33e-41ff-a505-bc70df413e58`, job `66d02f9c-c9d4-4919-8795-6df4d543291a`).
- Execution-register update commit: `6b7b75c7e34e8ee35ce44f6a5b9d5fe7436bc721`.
- Hosted D1 concurrency/isolation and live payout remain unverified/disabled.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.


## 2026-11-08 — Committed referral settlement immutability

- Extended the positive conserved-destination test: after commit, attempts to reopen the settlement, rewrite its attribution snapshot, or delete the settlement are rejected.
- The original `committed` status and attribution snapshot are asserted to remain intact.
- Test commit `b44dc4ac0bd1dd312a975d4e1ba966533141ebcb`: CircleCI `ci/circleci: verify` passed (workflow `12f73754-2e8c-4fda-ba7c-25c847f90262`, job `3d907969-0ca5-4032-9b55-a5bcc4d2c07c`).
- Execution-register update commit: `7fbc5de407728367b9eaa4fd08d418dd4336be4b`.
- Hosted D1 concurrency/isolation and live payout remain unverified/disabled.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.


## 2026-11-08 — TAHAWY claim reversal timestamp integrity

- Added a regression for a compensating TAHAWY aggregation reversal that changes only the original claim's `choice_confirmed_at` timestamp.
- The altered reversal is rejected; the same suite continues to cover a valid exact-match reversal and duplicate reversal rejection.
- Test commit `77229043becae3cdaf79c371bb742a1ade2822b2`: CircleCI `ci/circleci: verify` passed (workflow `b4201b9a-2f75-4ddc-9505-4d800cdac039`, job `fc16cca8-4d86-4fd7-bc5d-14e9a9f33aef`).
- Execution-register update commit: `62c2338d366ae0f534a2c62abfd448475c0afd6b`.
- Hosted D1 concurrency/isolation remains unverified; no conversion or payout path was activated.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.

## 2026-11-08 — Concurrent cashless V3 settlement writer regression

- Added a migration-backed SQLite regression that runs two TAHAWY-only V3 settlement writers concurrently for the same immutable input.
- Exactly one call creates the committed settlement and the other resolves as an idempotent replay; one beneficiary line remains, the 1,000-TAHAWY source pool is conserved, and no cash reserve is created.
- Exact test commit `b836754bc0479c491855d607e4688cf1a91175bd`: CircleCI `ci/circleci: verify` passed (workflow `01d7d905-6f3c-4232-9c9e-2027db3d8636`, job `3649765c-05f2-4070-a0a3-2dce73abee2c`).
- Execution-register update commit: `7ebd8a184f4354c8fb0a9739d7fe2ae11317a043`.
- Hosted D1 concurrency/isolation remains unverified; V3 stays opt-in and no conversion, payout, or reserve release was activated.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.

## 2026-11-08 — Cashless TAHAWY-only transfer provenance regression

- Added a migration-backed SQLite test for a complete vertical-to-horizontal TAHAWY-only mechanism transfer.
- The independent hold retains the original vertical source pool; the committed settlement records one transfer and one horizontal beneficiary line whose source remains vertical and effective mechanism is horizontal. The full 1,000 TAHAWY is conserved and no cash reserve is created.
- Exact test commit `5fa6d286de0f783564804175180ccfb590cb73b4`: CircleCI `ci/circleci: verify` passed (workflow `c8501dfb-6ac3-47b5-aefa-ff076c3e1cd4`, job `c5f14153-d699-4631-b0d1-d26e61335f7e`).
- Execution-register update commit: `f38492e11961b6b85072a1940fb8ff9f060f6d2a`.
- Hosted Cloudflare D1 concurrency/isolation remains unverified; V3 remains opt-in, with no production deployment, conversion, payout, or reserve release.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.

## 2026-11-08 — TAHAWY reversal integrity

- Added tests rejecting compensating reversals that alter the original choice timestamp or policy version.
- Added explicit tests for the one-reversal-per-claim invariant and duplicate reversal attempts under a different entry ID or reused idempotency key. The database already enforces the invariant with `uq_tahawy_aggregation_single_reversal`; no schema change was necessary.
- Test commits `defb52089273137e628c3c471948fa4ab75fc682` and `754c644b79940583c3b0220bd2e765318446e9c4` both passed CircleCI `ci/circleci: verify`.
- Execution-register update: `e5bf38244d912ca4879f8253bc37c601c9ff8761`.
- Hosted D1 concurrency/isolation and production compensation workflows remain unverified. No production activation, payout, conversion, or reserve release.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.

## 2026-11-08 — TAHAWY source guard audit

- Reviewed the claim-source ownership/amount guards, held-source lock, compensating-reversal requirement, terminal-state immutability, FX restrictions, EGP precision gate, and exact reversal evidence.
- Confirmed migration `0080_tahawy_source_terminal_states_immutable.sql` already protects reversed Association TAHAWY rows and the migration-backed suite already tests that terminal state. No additional schema migration was retained.
- Removed a redundant draft migration and recorded the audit in `docs/EXECUTION-REGISTER.md`.
- Cleanup commit `730338d2b9830c2eb6cee7648c0b90642a61f021` passed CircleCI.
- Hosted D1 behavior remains unverified; no production payout, conversion, or activation.


## 2026-11-08 — Financial-ledger acceptance consolidation

- Created `docs/FINANCIAL-LEDGER-ACCEPTANCE-MATRIX-2026-11-08.md` to close the current evidence review by financial invariant and test layer, reducing repeated isolated regression work.
- At audit start, branch head `7ac140067baea64e9b999d6d4afc3a86718b0da6` had an observed successful CircleCI verify status.
- Evidence now classified separately as SQLite migration/writer tests, built local Worker RPC against disposable local D1, and exact-SHA CircleCI. None of these is represented as hosted Cloudflare D1 or production acceptance.
- The review identifies already-covered TAHAWY immutable choice/reversal, Association terminal-state, V3 legacy-ownership, fulfillment-evidence, settlement conservation, reserve-held, and replay/concurrency invariants. No new test was added because the review did not establish a new code-level gap.
- Open: hosted D1 isolation/concurrency and production binding state; separately ordered P1 work for registration-tree weighting versioning, referral policy/schema reconciliation, and post-stockout three-entitlement compensation design.
- V3 remains opt-in/default-off. No reserve release, payout, SWENETR issuance, live-currency movement, production migration, merge, or deployment occurred.


## 2026-11-08 — Referral weighting and stockout eligibility evidence reconciliation

- Confirmed the approved registration-tree v2 4:2:1 algorithm and historical v1 1:2:4 algorithm are both implemented as immutable versions. Migration 0161 and its populated SQLite regression preserve old order/allocation/reward/settlement versions and reject stale or mismatched writers.
- Confirmed stockout episodes, explicit restock events, the owner-scoped idempotent restock server function, and the per-order/per-merchant horizontal eligibility ledger/guards are already connected to the V3 fulfillment batch.
- Reviewed the Worker RPC harness evidence for concurrent restock replay, changed-payload rejection, cross-owner denial, episode closure, and first/multi-hop horizontal entitlement sequencing. Reviewed SQLite tests for the three-entitlement allowance, fourth ineligible decision, stale concurrency, duplicate replay, and next-episode reset.
- Updated the financial acceptance matrix and reconciled the two domain audit documents; no runtime code or business policy was changed in this documentation pass.
- Hosted Cloudflare D1 and production binding state remain unverified. V3 remains default-off; no payout, reserve release, production migration, merge, or deployment occurred.


## 2026-11-08 — Referral settlement design/schema reconciliation

- Corrected stale design-only status labels in the referral settlement design and V3 persistence/schema documents. Historical checkpoints were retained but explicitly superseded by current implementation checkpoints.
- Confirmed current branch contains V3 enrollment/evidence, settlement plan/transfer/line persistence, legacy V2 writer exclusion, TAHAWY held aggregation/claim paths, and local Worker RPC integration behind a test-only opt-in binding.
- No runtime code or financial policy changed in this documentation pass. Hosted Cloudflare D1 and deployed configuration remain unverified; V3 remains non-live and default-off.


## 2026-11-08 — CBE freshness policy implemented

- Owner approved a four-calendar-day maximum age for CBE Official Exchange Rates, measured in Egypt-local dates, with no weekend/public-holiday extension.
- Replaced caller-configurable freshness age with a fixed non-overridable policy constant. Exact day-four acceptance and day-five rejection are covered in helper/provider tests.
- Updated the controlling owner decision, FX implementation tracker, and financial acceptance matrix. No customer-facing FX or financial conversion path was activated.
- CircleCI exact-head verification remains pending until the final documentation commits complete.


## 2026-11-08 — CBE freshness exact-head verification

- CircleCI `ci/circleci: verify` passed on exact code/test head `1c59ac2e7160c52687e375fb75018e1f6d26e492`.
- Four-day calendar freshness is fixed and non-overridable; exact day-four boundary passes and day-five data is rejected. Weekends and holidays receive no extension.
- No customer-facing FX, product/order currency expansion, or financial conversion was activated.


## 2026-11-08 — CBE owner-authorization documentation reconciliation

- Reconciled older FX research wording that still treated separate written CBE reuse permission as a blocking project prerequisite. The owner's 2026-11-07 instruction already authorized use of the official publicly published CBE data for the narrow indicative product-display purpose as a project-level risk decision.
- Preserved the distinction: this is not a legal opinion or a CBE-issued licence, and it does not permit hidden endpoint guessing, access-control/anti-automation bypass, or use of third-party aggregators.
- The authorization is bounded to official CBE direct EGP pairs, recorded Buy/Sell direction, attribution, ordinary public HTTPS access, and original-price-only fallback on stale/invalid/unavailable data.
- Added the owner-approved four-Egypt-calendar-day freshness ceiling with no weekend/public-holiday grace to the controlling architecture and provider evaluation documents.
- Customer display-currency preference, approved precision context for the original amount, isolated quote/read model, and zero-financial-side-effect acceptance remain open before any customer-facing converted amount is enabled.


## 2026-11-08 — CBE display arithmetic primitive added

- Added an isolated EGP→foreign indicative display arithmetic helper using direct CBE Sell quotes, exact BigInt math, quote-unit preservation (including JPY per 100), and half-up final presentation rounding.
- Added focused tests for normal and JPY-100 quotes, rounding, zero input, pair mismatch and invalid inputs.
- No quote fetch/cache, display-currency preference, UI, precision-source activation or financial write path was added. EGP-only commerce remains unchanged.
- Exact-head CircleCI for the new code/test commit is pending.


## 2026-11-08 — Direct CBE display quote resolver added

- Added a pure resolver that accepts only validated CBE Official Exchange Rates observations and produces direct EGP→foreign indicative quotes using the bank Sell side.
- Preserves source, series, date, retrieval timestamp, digest, quote units and four-day freshness evidence; unsupported, stale or malformed observations fail closed.
- Added focused tests for USD, JPY per 100, unsupported pairs, identity, stale data and tampered evidence.
- No fetch/cache/API/preference/UI integration or financial data path was connected. Exact-head CI is pending.


## 2026-11-08 — CBE display primitives exact-head CI verified

- CircleCI passed on code/test head `e07aa078f7af76f35a0974af2a1f20352f9b2078` and subsequent documentation head `716b316c9f187a67f58905bf6340dba41788d024`.
- The EGP→foreign display arithmetic and direct CBE quote resolver are CI-verified. The resolver preserves source provenance, Sell side, quote units and freshness; the arithmetic uses BigInt and final half-up rounding.
- No customer-facing quote, cache, preference, foreign-currency commerce or financial FX path was activated.

## 2026-11-08 — CLDR 49 display precision and CBE quote composition

- Owner approved the precision split: SIX/ISO 4217 remains the financial/accounting precision authority; CLDR 49 normal `_digits` is permitted only for indicative presentation formatting.
- Limited the optional CBE display precision resolver to the exact 18 currencies in the strict CBE Official Exchange Rates parser. Pinned the CLDR JSON source blob `3f66e0733c578ddea370fdcd2829263f31b40dfc`; no cash digits/rounding or full CLDR import.
- Added `cbe-display-precision.ts`, the precision-bound amount wrapper, and `cbe-egp-display-result.ts` to compose a validated CBE observation, direct Sell-side quote, precision provenance and BigInt display amount.
- Added tests covering all 18 digits, exact allowlist, USD/JPY, JPY per 100, unsupported targets and stale observations.
- CircleCI `ci/circleci: verify` passed on exact code/test head `f1a05a7e6766fac560f4fe9844a651af8a2ac0cd` and final documentation head `707421b3a9a6a5f35752a77d1f20552c741ab755`.
- No customer-facing display, preference, API/cache, foreign-currency product/order support, financial precision registry, or financial writer was activated. SIX source licensing/reuse and registry seeding remain separate gates.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.

## 2026-11-08 — Customer display preference persistence

- Added migration `0181_customer_display_currency_preference.sql` after the actual current migration head `0180`; the earlier temporary `0159` filename was removed before acceptance to preserve sequential migration order.
- Added a nullable customer-only preference with database-level allowlist/role triggers; NULL preserves original-price-only behavior.
- Added strict shared currency allowlist and unit tests.
- Added authenticated no-store preference read/write API functions.
- Added customer `/account` settings UI and changed customer login/registration redirect to that page.
- The UI stores a preference only. No converted amount is rendered and no live CBE fetch occurs; source-use rights remain an independent gate.
- Added SQLite migration tests covering allowed/unsupported values, role separation and role-change behavior.
- **Verification:** pending exact-head CI after these changes.
- **Hours:** no measured elapsed-hours figure available; historical baseline unchanged.


**Verification completed:** CircleCI `ci/circleci: verify` passed on exact implementation head `f47415c45bc10a0fde230fd897632b1cdca700eb` (`https://app.circleci.com/workflow/b06433bc-9b19-407a-918c-b019e6d5af35/job/92748ea3-6eeb-41b5-b08f-9726e6b58438`). The configured job completed lint, typecheck, full tests, local D1 migration smoke test, Cloudflare Worker build, server-function transport checks, currency-precision runtime checks, HTTP/RPC security checks and production bundle build. No deployment occurred.

## 2026-11-08 — CBE commercial-reuse rights gate reviewed

A targeted review of the official CBE website disclaimer found that CBE claims copyright over website text, graphics and information. Its stated permitted uses describe printing/downloading for personal use, short extracts for personal use, and hyperlinks; where information is distributed or reproduced, CBE must be cited, the information must remain accurate, and transformations (including calculated average rates) must be disclosed. The disclaimer ends with “All rights reserved 2026”. This is not an affirmative commercial redistribution/API license for a commercial marketplace.

The public AllRatesToday CBE mirror is not a substitute for permission: the surfaced dataset metadata identifies the data license as CC BY-NC 4.0 (non-commercial), even though the repository's SDK code is MIT. Code license and underlying rate-data license are separate. Do not use that mirrored dataset/API for SWENETR commercial customer display without a separate commercial grant.

**Gate decision for implementation:** keep the CBE parser/provider and pure calculation tests as isolated research/test primitives only. Do not connect the live provider to customer requests, scheduled ingestion, shared cache, storefront rendering, or any production endpoint until written commercial reuse permission is obtained from CBE or a different source provides an explicit commercial license. The customer preference may be saved, but the storefront must continue to show the merchant-listed price only. This is a rights-risk engineering gate, not a legal opinion.

Sources reviewed:
- CBE disclaimer: https://www.cbe.org.eg/en/disclaimer
- AllRatesToday CBE API/data description: https://allratestoday.com/central-bank-rates-api/cbe
- AllRatesToday dataset license metadata: https://huggingface.co/datasets/AllRatesToday/central-bank-exchange-rates

## 2026-11-08 — Frankfurter commercial-use and EGP provenance review

Frankfurter is a promising no-key, zero-cost candidate, but the license boundary is more nuanced than its MIT software license:

- Frankfurter's current license page says its software/docs are MIT, but its rate data are collected from central banks and official institutions; it does not own the rates or grant rights the upstream provider does. Where a provider publishes terms, those terms apply.
- Its FAQ says the default blended rates are free for commercial use and local caching is permitted. However, the same license page expressly keeps provider terms relevant, and the CBE provider page links directly to the CBE disclaimer as its terms.
- Frankfurter lists EGP coverage (1994–present, 28 providers) and a CBE provider series (2024–present, 19 currencies). Its provider-specific CBE endpoint therefore remains subject to CBE terms. The CBE disclaimer does not affirmatively grant commercial redistribution rights.
- Do not infer that a blended EGP output is automatically cleared merely because Frankfurter describes blended rates as commercially usable; Frankfurter also states it cannot grant rights the upstream provider does not. Written clarification from Frankfurter is required on whether its commercial-use permission covers blended EGP outputs that may incorporate CBE observations, or choose a separately licensed EGP provider.

**Current decision:** no production FX endpoint or ingestion is activated. Keep the customer preference layer active as a preference only; show original merchant prices only. Next technical step is a provider-neutral adapter contract and source eligibility matrix, with each pair/provider route blocked until its own commercial-use terms are established.

Sources:
- Frankfurter license and upstream-provider terms: https://frankfurter.dev/license/
- Frankfurter commercial-use FAQ and API coverage: https://frankfurter.dev/
- EGP coverage: https://frankfurter.dev/currencies/egp/
- CBE provider page and linked terms: https://frankfurter.dev/providers/cbe/
- CBE disclaimer: https://www.cbe.org.eg/en/disclaimer

## 2026-11-08 — Runtime source-rights fail-closed gate

Added `fx-display-source-policy.ts` and focused tests. The current candidate identifiers (direct CBE page, Frankfurter CBE provider route, Frankfurter blended EGP route, and AllRatesToday CBE mirror) are all explicitly blocked. Unknown source identifiers also fail closed. Any future source activation requires a reviewed code change that records a commercial-use approval and its evidence; MIT licensing of an API client cannot be treated as a data license.

The policy is intentionally not wired to customer requests because there is no production quote endpoint yet. The customer preference remains a saved presentation preference only. This guard is an additional defense against accidental source activation while the provider rights question is resolved.

## 2026-11-08 — Provider-neutral read-only quote contract

Added `fx-display-provider-contract.ts` as the source-independent boundary for future product-display quotes. It requires an explicit source identifier, exact requested target currency, HTTPS source URL, publication and retrieval timestamps, and a positive exact rational rate represented by BigInt numerator/denominator (never floating point). The resolver validates the direct-display currency allowlist, integer-only minor-unit conversion, quote freshness and retrieval timestamp. It is read-only and has no database/cache/financial-writer dependency.

Crucially, the commercial source policy is checked **before** the adapter is invoked. All currently reviewed providers remain blocked, so no adapter can fetch rates through this contract today. The new tests assert this fail-closed ordering and unsupported-currency/input rejection. The contract does not authorize any provider, activate a quote endpoint, or render a converted product price.

Verification for this addition: pending exact-head CI.

## 2026-11-08 — Additional Egypt-focused FX provider rights review

Two no-key candidates were checked against their published terms:

- **Daleelak free API:** the endpoint is available without a key and describes the feed as informational; however, its own API page says the free tier is “for information only” and its FAQ says a commercial license is coming with the paid tier. It is therefore not cleared for commercial product-display use on the free tier. The terms also describe the feed as indicative and recommend confirming rates with the bank.
- **ExchangeRate-API Open Access:** the documentation allows commercial currency-conversion use and caching with attribution, but its binding terms prohibit redistribution and prohibit use in a product/service offering programmatic or automatic access to exchange-rate data. That restriction is not safely compatible with SWENETR's product-display use without written provider confirmation. Its terms also disclaim suitability for actual transactions/financial data; SWENETR must never use it for financial writers in any case.

Both candidates were added to the runtime source policy as blocked:
- `daleelak_free_tier` — `commercial_license_not_included_in_free_tier`
- `exchangerate_api_open` — `no_redistribution_or_automated_access`

Frankfurter blended EGP remains the only promising no-key route identified in this review, but remains blocked pending written clarification of its commercial-use grant in the presence of upstream EGP/CBE observations. No provider has been activated.

Evidence:
- Daleelak API and its commercial-license FAQ: https://getdaleelak.com/en/api
- Daleelak terms: https://getdaleelak.com/en/terms
- ExchangeRate-API Open Access documentation: https://www.exchangerate-api.com/docs/free
- ExchangeRate-API terms, especially License and Data Caching Policy: https://www.exchangerate-api.com/terms
- Frankfurter license and upstream-provider terms: https://frankfurter.dev/license/

## 2026-11-08 — Exact FX display arithmetic isolated and tested

Extracted `calculateIndicativeFxDisplayMinorAmount` into `fx-display-minor-amount.ts`. The pure helper accepts only BigInt source minor units and a positive exact rational rate; it fixes the source scale at EGP's two minor digits and accepts only a target display scale from 0 to 3. It performs half-up rounding entirely with integer arithmetic and has no provider, source-rights, persistence, order, commission, or financial-writer dependency.

Added tests for:
- EGP-to-target rational conversion;
- zero-, two-, and three-digit target scales;
- exact half-unit rounding;
- amounts beyond JavaScript's safe integer range;
- negative amounts, unsupported precision, zero/invalid rates.

The provider-neutral quote contract now delegates to this tested arithmetic helper after its commercial-source gate, target allowlist, quote-source/target matching, pinned HTTPS host, and timestamp/freshness checks.

**Verification:** CircleCI `ci/circleci: verify` passed on exact code-and-test head `ef2497490ac5f36318239213116ed6bc8affb0d2`: https://app.circleci.com/workflow/a0e05263-ab58-4557-8925-cc107a4e7187/job/4060c829-5957-4a1c-bc10-08e88afec3a9. This is a pure calculation and policy-boundary test; no FX provider was activated and no customer-facing converted price was enabled.

## 2026-11-08 — Dedicated product-display freshness boundary

During review, the adapter contract was found to be calling the deprecated legacy `fx-quote-freshness.ts` helper, whose own contract explicitly forbids reuse in product-display flows. Corrected this before activation: added independent `fx-display-quote-freshness.ts` with strict timezone-qualified timestamp validation, impossible-date rejection, explicit future-skew handling, source identifier validation, and maximum-age checks. The display quote adapter now uses only this dedicated helper; the deprecated legacy helper remains untouched.

Added tests for UTC and numeric-offset instants, stale observations, future timestamps, impossible dates, ambiguous local timestamps, RFC3339 unknown offset, invalid offset bounds, and invalid freshness controls.

**Verification:** CircleCI `ci/circleci: verify` passed on exact code-and-test head `3efbff25c69e0ec15652ce9fb03a039dc3452145`: https://app.circleci.com/workflow/28826e27-8bc2-45bf-b5d5-79028c6e483a/job/d6bf72ba-b982-4adf-95b8-a7d69279301f. No provider or customer-facing quote path was activated.

Additional fail-closed regression coverage: the provider-contract test now iterates every currently listed source candidate and asserts that each one throws at the commercial-rights gate before its adapter's `fetchQuote` function is called. CircleCI passed this expanded test set on exact head `4ac65c54e89ba254f6f9689d023e27e61f593e08`: https://app.circleci.com/workflow/4176ba65-3f78-43ea-a7ef-75cb63ae2cad/job/ab9e68ae-0980-4832-a318-a781b5a01068.

## 2026-11-08 — ExchangeRate.dev candidate rights and coverage review

A new provider candidate was reviewed: **ExchangeRate.dev** (Nusantara Ventures, LLC).

Published terms reviewed on 2026-11-08:
- The Free plan is $0/month, 5,000 API calls/month, 10 requests/minute, and a 15-minute delay; visible linked credit is required.
- The provider's terms expressly permit commercial display on the integrator's own website/app on the Free plan only with a visible link reading **“Rates by Exchangerate.dev”** on each page/screen displaying the data.
- The same terms prohibit reselling, redistributing, sublicensing, or passing raw/derived rates through SWENETR's own API, SDK, feed, file export, or dataset without a separate written agreement. A display-only integration must not expose a SWENETR rate feed or bulk export.
- Its documentation labels rates indicative and prohibits use for settlement, regulated trading, financial reporting, or as an authoritative source. This candidate could only ever support the separately scoped product-display estimate, never transaction pricing or any financial writer.
- Its API documentation describes source/effective-time/freshness metadata and a 144-currency catalogue; an Arabic public conversion page visibly lists EGP. This is not yet proof that the exact EGP/USD quote route is available on the intended endpoint or which upstream source supplies EGP.

**Disposition: blocked, not approved.** The free-plan display grant is promising, but the following remain unverified:
1. A live EGP-base response from the documented API with EGP/USD availability, exact quote direction, source class, effective timestamp, and stale/derived flags.
2. The provenance and licensing/redistribution rights of the upstream observations used specifically for EGP. The API provider's own display grant does not automatically prove it has all upstream rights needed for that EGP observation.
3. Whether internal caching for this exact product-display use is permitted, retention limits, and whether a linked credit adjacent to the converted product price satisfies the provider's requirement.
4. Whether any EGP quote is a direct observation or derived cross; do not silently use a derived quote where the architecture requires a direct source.
5. Whether the provider's current Free-plan limits and terms remain stable enough for the zero-cost operating policy.

Runtime policy entry added:
- `exchangerate_dev_free` — `blocked`
- reason: `egp_upstream_provenance_and_cache_terms_unconfirmed`
- pinned API origin: `api.exchangerate.dev`

The candidate is included in the exhaustive blocked-provider regression test. No API request, key creation, cache, scheduled job, provider adapter, customer price conversion, or public attribution UI was activated. The user-facing display remains original merchant price only.

Evidence reviewed:
- Documentation: https://exchangerate.dev/docs
- API reference and metadata: https://exchangerate.dev/docs/api-reference
- Free-plan pricing and commercial-use terms: https://exchangerate.dev/pricing
- Terms of Service (effective 2026-10-08; revised 2026-10-18): https://exchangerate.dev/terms
- Methodology: https://exchangerate.dev/methodology
- Public Arabic conversion page listing EGP: https://exchangerate.dev/ar/convert

## 2026-11-08 — Quote-validation boundary hardening

A follow-up source review caught a stale identifier left in the provider contract after the earlier freshness-helper separation: the retrieval timestamp check still referenced the legacy `isFxQuoteFresh` name. This was corrected so both publication and retrieval timestamps use the dedicated product-display freshness validator. The two timestamps must be valid timezone-qualified instants, publication must be within the configured age window, retrieval must not be in the future, and retrieval cannot precede publication.

Quote-shape/provenance validation was extracted into a pure `validateFxDisplayProviderQuote` function so its rules can be tested independently even while all commercial sources are blocked. Tests now cover a valid but unapproved quote shape, mismatched source and target, arbitrary HTTPS host, invalid rational rate, stale publication, retrieval-before-publication, future retrieval, and the new ExchangeRate.dev API-host pin. Passing this validator does **not** grant commercial approval; the runtime policy gate remains before all adapter network calls.

No quote-fetch adapter or customer-facing conversion was enabled.

## 2026-11-08 — Lossless decimal-rate boundary

Added `parsePositiveDecimalRate` to convert an original decimal text token into a reduced BigInt rational without passing through JavaScript `number`. It rejects numeric inputs, exponent notation, malformed/ambiguous decimals, non-positive rates, and more than 18 fractional digits. Tests cover reduction, trailing zeros, high precision, and rejection cases.

This is deliberately a parser for the original decimal token, not a JSON-number coercion helper. A future provider adapter must preserve the raw decimal lexeme (or use a reviewed lossless JSON parser) before calling it. It must not call `String(parsedNumber)` and claim that the original provider precision was preserved. No provider client or API request was added.


## 2026-11-08 — Fawaz exchange-api CC0 snapshot: upstream rights blocker

The repository fawazahmed0/exchange-api was inspected directly through its GitHub source, including LICENSE, README, currscript.js, package.json, and .github/workflows/run.yml. Its repository LICENSE is CC0 1.0, which is broad for rights held by the affirmer, but section 4(c) expressly disclaims responsibility for clearing rights held by other persons and obtaining third-party permissions. The npm package metadata currently reports License: none, so the published artifact's own licensing metadata is not identical to the repository's CC0 declaration.

The critical issue is upstream provenance. The build workflow consumes secret inputs CURRLINK, CURRLINK2, CURRLINK3, CURRLINK3KEY, and CRYPTOLINK. The source script fetches a primary currency feed, a second feed by browser interception, and a crypto feed; it parses source values through JavaScript floating-point numbers, combines them, and generates daily cross-rates. The exact source URLs are not published in the repository. In public issue #36, the maintainer stated that the service previously scraped Google/Bing and then switched to a stable paid API whose name is withheld because the URL contains API keys. In issue #147, an auditor asked for the rates' origin and the maintainer directed them to issue #36; no upstream provider identity or licence grant was disclosed.

Consequences for SWENETR:
- The repository's CC0 declaration cannot be treated as proof that the maintainer owns or can sublicense the upstream source observations.
- No direct evidence was found that the hidden paid provider authorizes redistribution or commercial product display of its data through this generated snapshot.
- The build script uses floating-point parsing/normalization, so it is not a suitable exact-decimal source for the current BigInt quote contract without an independent lossless source-token path.
- The data is described as daily updated and does not carry per-pair effective-time/source/freshness metadata in the published API schema. It cannot meet a stronger provenance/freshness requirement merely because the files are dated.

**Disposition: blocked.** Added runtime policy candidate `fawaz_exchange_api_cc0` with reason `upstream_rate_data_license_and_provenance_unknown`. Its documented origins are pinned in the quote validator to jsDelivr and the Cloudflare fallback (`latest` or ISO-date subdomain), with tests rejecting arbitrary lookalike subdomains. The policy still rejects it before any adapter network call.

Evidence:
- Repository and CC0 licence: https://github.com/fawazahmed0/exchange-api
- Build script: https://github.com/fawazahmed0/exchange-api/blob/main/currscript.js
- Daily publication workflow: https://github.com/fawazahmed0/exchange-api/blob/main/.github/workflows/run.yml
- Maintainer's upstream-source explanation: https://github.com/fawazahmed0/exchange-api/issues/36
- Auditor provenance question and maintainer referral: https://github.com/fawazahmed0/exchange-api/issues/147
- Published package metadata: https://www.npmjs.com/package/@fawazahmed0/currency-api

No API request, key, scraping, data ingestion, cache, or customer conversion was activated.


### CBE display-result runtime gate closed by default

A final boundary audit found that the existing CBE-specific pure quote builder and amount composer predated the provider-neutral source-policy gate. The CBE transport reader remains available for isolated source inspection and parser tests, but the final customer-facing result composer now calls assertFxDisplaySourceApproved("cbe_official_page") before returning any converted amount. Since CBE remains blocked in the current commercial-rights policy, valid USD/JPY display-result attempts fail closed; unsupported/EGP identity targets still return no secondary amount, and stale observations are rejected. Tests were changed to assert this blocked state rather than imply that a customer amount is currently available. The separate CBE quote-shape and arithmetic tests remain for future approved-source work.


The customer account display-currency settings page now follows the site's persisted language preference (`swenetr-language`) and renders Arabic RTL or English LTR copy, including currency names, labels, explanatory text, save feedback, and navigation. Non-Arabic selections use the site's existing English fallback. This closes the earlier Arabic-only page gap without changing the stored preference/API contract or enabling converted prices.


**Exact-head verification after the isolation guard, CBE display-result rights gate, and bilingual account settings:** CircleCI ci/circleci: verify passed on `7e0527acd0c4ff0f73c1fb7200338a11e3c52f68`: https://app.circleci.com/workflow/0207f508-260a-4767-92da-897086e6f59a/job/dfcdd873-1e08-485d-ac8a-b8599288e729. The configured CI suite includes lint, typecheck, full Bun tests, local D1 migration smoke, Worker build/RPC checks, currency precision/security checks, and production bundle build. No browser-based visual/E2E test or hosted D1 test is claimed.


## 2026-11-08 — AfriRate Free candidate: promising terms, unresolved rate-side match

AfriRate (Statotech Systems) is a stronger Egypt-focused candidate than a generic blended feed, and its published terms are materially clearer about first-party product use:

- Its Free API tier is 10 requests/minute and 300/day, requires a bearer API key, and has a server API base at `https://afrirate.statotec.com/api/v1/`.
- Its terms (last updated 15 October 2026) say rates are fetched directly from each central bank and republished with source attribution intact. Section 3 expressly says edge caching for your own product is fine, while reselling/mirroring the API verbatim or rebroadcasting raw data as a competing service is prohibited. This is promising for an integrated SWENETR display, but the exact commercial customer-facing display grant and downstream attribution wording should still be confirmed in writing under the parent Statotech terms.
- API responses preserve rates as decimal strings and include `source`, `rate_date`, `updated_at`, `stale`, and optional `bid`/`ask` fields. This is a better fit for exact parsing and freshness than feeds that return only floating-point numbers.
- The Egypt page currently exposes six pairs (USD, GBP, EUR, AUD, CNY, JPY), sourced as `cbe`, with 10/min and 300/day free limits. It is not coverage for all 18 preferred display currencies; missing pairs must fall back to the original merchant price only.
- The public Egypt page describes the displayed number as a mid-market reference and exposes bid/ask separately. The observed USD/EGP number is consistent with the CBE Average Market Rate page, not necessarily the separate CBE Official Exchange Rates page used by the existing CBE parser. The current SWENETR CBE display model deliberately selects the CBE Sell side for EGP→foreign display. AfriRate's `ask` mapping to CBE Sell must be confirmed before it can be substituted; do not silently replace sell-side display with midpoint.
- The upstream CBE source is still subject to the CBE public-data rights question. AfriRate's terms say it preserves attribution but do not themselves prove the upstream CBE licence; the project's owner-approved limited indicative-display risk assumption remains documented separately and is not a legal opinion.
- The provider's public page showed a latest Egypt rate date of 2026-11-05 while the site was updated roughly 16 hours earlier. The API's `stale` flag and source `updated_at` must be treated as authoritative; do not assume a fresh HTTP response means a fresh rate.
- Privacy disclosure says API keys are stored in plaintext by the provider and identifies AWS EC2 as the data-service subprocessor. If later used, keep the key only in server-side secret storage, never in browser code or URLs. The docs explicitly prefer Authorization headers because query parameters leak into logs/history.

**Disposition: blocked pending written confirmation.** Policy candidate `afrirate_free` is blocked with reason `commercial_display_scope_and_rate_side_unconfirmed`; allowed API origin is pinned to `afrirate.statotec.com`. Required confirmation: (1) commercial display to SWENETR end customers is expressly permitted on the free tier; (2) edge cache retention and source attribution requirements for the exact product-page use; (3) whether `ask` is exactly the CBE sell side and whether the feed uses the CBE Average Market Rate rather than the official exchange-rate table; (4) direct EGP pair coverage and source freshness guarantees. No account, key, API request, cache, or adapter was created.

Evidence:
- API docs: https://afrirate.statotec.com/docs
- Terms of Service: https://afrirate.statotec.com/terms
- Privacy policy: https://afrirate.statotec.com/privacy
- Egypt source page: https://afrirate.statotec.com/egypt
- CBE Average Market Rate page: https://www.cbe.org.eg/en/economic-research/statistics/exchange-rates
- CBE Official Exchange Rates page: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates


### AfriRate Free plan commercial-use disposition

The pricing page changes the practical assessment: Free is described as suitable for personal projects, side tools, and most embed widgets; Starter ($9.99/month) is the tier described for side businesses and small production apps; Pro ($29/month) is for production apps and B2B integrations. Because SWENETR is intended to be a commercial production platform, the Free tier cannot be treated as approved for production customer display even though the general terms allow building with the API and edge caching for your own product. Under the project's free-tools-first rule, AfriRate Free is therefore blocked with runtime reason `production_commercial_use_requires_paid_plan`. Starter is the lowest published tier that appears aimed at production use, but no paid plan was selected or purchased. The remaining technical questions (exact CBE source series, bid/ask mapping, attribution) would still need written clarification before any paid-tier integration.


**Exact-head CI after AfriRate review, nine-source policy matrix, expanded financial-isolation scan, and quote-provenance validation:** CircleCI ci/circleci: verify passed on `570e0cef88430c9ab24d3b6994ea96efa5056c0c`: https://app.circleci.com/workflow/f9bb02df-228f-4ed3-938a-279e47aabb5d/job/e919a725-c868-4bf8-ac83-61bb77c79d64.


## 2026-11-08 — Fexant Free CBE API review

Fexant is a stronger commercial-use candidate than the providers whose Free tiers are explicitly non-commercial:

- Its published Terms (last updated 24 October 2026) grant temporary use for personal **or commercial** purposes on the API service, and prohibit only misrepresenting the data source, unlawful use, and reverse engineering among the listed restrictions. Its pricing FAQ says all plans, including the Free Starter plan, may be used commercially.
- Free Starter is $0, 10 requests/minute, 100 requests/day, current rates only, no webhooks or SLA. A single full CBE bank-rates request per day could fit this quota if caching/retention is permitted.
- Fexant identifies the Central Bank of Egypt as bank code CBE and shows Buy, Sell, and Mid values plus a latest rate date and last-update timestamp. Its CBE page shows nine pairs (USD, EUR, GBP, CHF, JPY, SAR, KWD, AED, CNY), with JPY quoted per 100 units.
- Its page explicitly links the source rates page to CBE `/en/economic-research/statistics/exchange-rates`, the Average Market Rate page, not the separate `/cbe-exchange-rates` page used by SWENETR's current CBE official-rate parser. The feed's values therefore cannot be assumed to match the current SWENETR CBE Official Sell-side model; the exact CBE series and the meaning/mapping of Fexant Buy/Sell/Mid must be confirmed.
- API docs show a JSON numeric `rate` field (example `92.5`), not a decimal string. Until a real response is inspected, do not assume the original decimal token is preserved by `JSON.parse` or coerce a JS number back to text. The current exact arithmetic boundary requires a lossless decimal token or a separately verified fixed-scale integer.
- Terms use the phrase “temporarily use” but do not specify cache TTL/retention or whether customer-facing price display in a commercial marketplace is expressly included. The commercial-use grant is promising, but obtain written confirmation of product-page display, short-lived cache retention, attribution, and source-series semantics before activation.
- Fexant updates its central-bank feeds twice daily (09:00 and 14:00 UTC); its CBE page showed latest rate date 2026-11-05 and last update 2026-11-07 16:01 UTC. The snapshot date, not the fetch time alone, must control freshness. No stale flag is documented in the inspected API response example.

**Disposition: blocked, but high-priority candidate.** Runtime policy candidate `fexant_free` remains blocked with reason `source_series_cache_and_lossless_rate_representation_unconfirmed`; API origin is pinned to `www.fexant.com`. Required evidence before activation: written confirmation of product display and cache retention; an exact API sample with full CBE rows and source-series identification; a precision-preserving numeric representation strategy; and explicit confirmation whether its “Sell” field matches the CBE Sell side already chosen in SWENETR. The CBE upstream public-data rights assumption remains separately documented. No key was requested, no API request was sent, and no provider was activated.

Evidence:
- Terms: https://www.fexant.com/terms
- Pricing and commercial-use FAQ: https://www.fexant.com/pricing
- API reference: https://www.fexant.com/docs/api
- CBE bank page: https://www.fexant.com/bank/CBE
- CBE USD/EGP history: https://www.fexant.com/currency-pair/CBE/USD-EGP
- Help Center: https://www.fexant.com/support


## 2026-11-08 — Apply the user's owner-approved CBE display-only decision

The prior user decision was retrieved and applied to the runtime policy: treat CBE's public government-published data as available for SWENETR's limited indicative product-price display without waiting for separate written permission. This is an owner-accepted operational risk assumption, **not** a legal conclusion or proof that CBE grants a commercial redistribution licence. The permitted scope is only an indicative secondary price display; it does not authorize transaction pricing, binding quotes, orders, financial records, commissions, ledgers, reserves, wallets, settlement, or payouts.

The CBE official source policy is now the sole approved source (`cbe_official_page`, reason `owner_accepted_limited_indicative_display_risk`). Its existing CBE parser/provider and display quote/result path may be used for a direct EGP→foreign indicative display, using the already-established CBE Sell side and CLDR-49 target precision. All other nine reviewed provider candidates remain blocked.

**Explicit storage constraint from the same decision:** no caching and no persistent storage of CBE rate snapshots. A future customer display request must fetch one CBE observation for that request, validate its publication date and source evidence, compute the display amount in memory, return the result, and discard the observation. Do not add D1/KV/R2 storage, Cache API, edge cache, in-memory cross-request cache, scheduled ingestion, or rate snapshot tables unless the user separately authorizes that change. Avoid repeated fetches within one page load: one observation should serve all eligible EGP products in that response.

Current implementation status: source policy and pure display-result boundary now reflect the owner decision, and tests again verify CBE USD Sell-side and JPY-per-100 result composition. The product listing/API is **not yet wired** to fetch CBE or return converted prices. No customer-facing converted amount is currently rendered, and no cache/storage was introduced. Before wiring the page, add a server-only authenticated customer read path that fetches CBE once per request, returns optional display amounts only for the saved preference and eligible EGP products, and always falls back to the original merchant-listed price if the fetch/validation/target pair fails. Keep the CBE API key-free direct page reader as it is; do not introduce an aggregator key for this approved CBE path.


## 2026-11-08 — No-cache CBE customer product-display path wired

Implemented the first customer-facing display path under the owner-approved CBE-only scope:
- `listProducts` now checks the signed-in user's customer role and saved display preference. Anonymous users, merchants, suppliers, customers with NULL preference, EGP preference, or unsupported currency receive the original product rows only.
- For an authenticated customer with an approved foreign display preference, the server performs exactly one direct CBE official-rates fetch for that product-list request. The observation is held only in request memory and used for all eligible EGP products in that response; no rate cache, database table, KV/R2, Cache API, scheduled ingestion, or cross-request memory cache was added.
- The personalized response is marked `Cache-Control: private, no-store`. If the CBE fetch, freshness validation, target currency, rate selection, or arithmetic fails, the API returns the original product rows unchanged.
- A pure enrichment helper adds only optional `display_price_minor`, `display_currency`, `display_rate_date`, and `display_rate_side="sell"` fields. It preserves `price_minor` and `currency` exactly, skips non-EGP/unsafe/unsupported amounts, and rejects display amounts beyond JavaScript safe integer precision.
- The store card shows the original merchant-listed price as primary and a secondary “indicative CBE Sell-side” amount with the CBE source link and rate date. The order action still uses the original product price/currency; no converted amount is sent into checkout or any financial writer.
- Account display preference page now supports Arabic RTL and English LTR using the saved site language.

The financial isolation regression keeps the display enrichment and CBE quote modules out of commission, ledger, reserve, wallet, settlement, referral, TAHAWY, and financial conversion writers. The commerce API test asserts that the CBE fetch is confined to the product-list handler, occurs once per request, uses `private, no-store`, and introduces no writes or cache calls.

**Verification:** pending exact-head CircleCI for this wiring change. No visual browser/E2E test is claimed. CBE rate snapshots are not stored or cached.


## 2026-11-08 — Customer product-list CBE display integration

The customer storefront read path is now wired for the previously owner-approved, limited CBE display-only scope. `listProducts` first loads the original merchant-listed products, then checks the authenticated session and `customer` role, reads that customer's nullable display-currency preference, and exits unchanged for anonymous users, non-customers, NULL preference, EGP identity, or an unsupported code. For an opted-in customer with a supported foreign display currency, it sets `Cache-Control: private, no-store`, fetches the CBE Official Exchange Rates page exactly once for that server request, and enriches eligible EGP products in memory using the validated CBE Sell-side quote and CLDR-49 presentation precision. It does not persist or cache the rate observation. All original `price_minor` and `currency` fields remain unchanged; non-EGP products remain unchanged; unavailable, stale, unsupported, or invalid quotes omit only the secondary amount and retain the merchant price.

The home product cards now show the merchant-listed price as the primary amount and, only when the optional server result exists, a secondary approximate amount with CBE Sell-side attribution and publication date. The CBE source link points to the official CBE rates page. No checkout/order/commission/ledger/reserve/wallet/settlement/payout code was changed. The customer's preference remains a presentation setting only and is not copied into any transaction record.

Regression coverage now includes the pure enrichment helper (original-price immutability, non-EGP preservation, EGP identity/unsupported currency fallback, unsafe amount fallback, stale observation fallback) and a source-level API guard (single CBE fetch and enrichment call, customer-role gate, allowlist check, private no-store header, no database writes or Cache API). The exact-head CircleCI run for the current integration checkpoint must be recorded separately after the latest test change. No browser visual/E2E test or production deployment is claimed.

**Operational constraint:** direct CBE retrieval occurs once per opted-in customer product-list request, with no cross-request cache. Do not add shared cache, persistence, scheduled ingestion, rate tables, or aggregator provider without a separate owner decision. The display amount is informational only and must never flow into order placement or financial calculations.


**Exact-head verification — customer product-list CBE display integration plus storefront regression:** CircleCI `ci/circleci: verify` passed on `70aed2df4390292299ebc7d2b3e4fa63185a8a71`: https://app.circleci.com/workflow/e50ca5f0-db72-45bc-9ffe-72f532da59cb/job/d45ed8d6-afb4-4912-9ddd-2d3674dd7622. The passing run includes the new API boundary and storefront primary/secondary price checks. The page remains un-deployed; no visual browser/E2E validation is claimed.


**Exact-head verification — CBE request quota guard:** CircleCI `ci/circleci: verify` passed on `a990b3612911ccc56a5440c60e9e24fae64ad615`: https://app.circleci.com/workflow/003c0421-08a5-4c64-bc6f-e8f04f35825c/job/fadf9c83-e068-4205-9de1-86200a2e7f83. The product-list handler now skips the CBE request unless at least one EGP product has a non-negative safe-integer minor-unit price; this avoids consuming the provider's request budget for irrelevant catalogs. The regression asserts this guard. The prior customer-only, no-store, one-fetch, no-persistence behavior is unchanged.


**Account-settings localization correction:** The account settings page now treats an unset saved-language key consistently with its initial Arabic default when reporting a load failure; an explicit saved English selection still receives English copy. No preference or currency behavior changed. Exact-head CircleCI passed on `80571e879ce68e42c186a08644615eb88cc5f1d7`: https://app.circleci.com/workflow/93325e5c-b7eb-4d9c-a8f2-b3f44f2629f8/job/082d0c75-6450-4f73-a06d-7af3c8fca796.


**Documentation consistency pass:** Reconciled the older provider-audit paragraphs with the later owner-approved CBE-only exception and the now-integrated customer product-list path. Historical statements that all sources were blocked or that storefront wiring had not yet occurred are now explicitly marked as historical checkpoints; current state is stated accurately: CBE alone is approved for limited indicative display, the other nine reviewed candidates remain blocked, and the CBE observation is request-scoped with no cache/persistence. The account-settings default-language correction is also included in this branch. CI status for this documentation-only reconciliation is being checked on the exact resulting head.


## 2026-11-08 — CLDR-49 secondary-price formatter and order isolation

A storefront formatting audit found that the existing merchant-price formatter intentionally suppresses foreign-currency values because foreign currencies are not activated for commerce. That formatter remains unchanged. A separate `formatCbeIndicativeDisplayPrice` now formats only the optional secondary CBE amount, deriving fixed fraction digits from the pinned CLDR-49 CBE display precision map (e.g. USD 2, JPY 0, KWD 3). Unsupported currencies, unsafe/negative values, or formatting errors return no secondary amount. This keeps display formatting distinct from the merchant-listed price and financial currency registry.

The enrichment path now rejects zero-value source prices and the API skips the CBE request unless at least one product has a positive, safe-integer EGP amount. The storefront regression verifies that the original merchant price remains primary and that the modal/commission preview/order payload continue to use the original product ID and merchant price fields; display-only amount/currency fields are not sent to `placeOrder`. The dedicated formatter has USD/JPY/KWD precision tests and remains excluded from financial writers.

**Exact-head CircleCI:** `ci/circleci: verify` passed on `ceaa758863718d28a02fbe8db0dda4cd9d3e1745`: https://app.circleci.com/workflow/44a6ffe6-c028-4d53-b46c-006540c7fb84/job/80fe294c-6e94-40f0-9c53-103b58da7dda. No browser visual/E2E run or deployment is claimed.


**Formatting precision hardening:** The secondary CBE formatter now keeps the amount in BigInt major/minor units and uses `Intl.NumberFormat.formatToParts` only for locale grouping, currency placement, decimal separator, and localized fractional digits. This avoids converting a large safe minor-unit integer to a floating-point major amount and accidentally losing the last minor units. A maximum-safe-integer regression verifies the exact USD `.91` fractional tail; the formatter tests also cover USD 2 digits, JPY 0 digits, and KWD 3 digits. Exact-head CircleCI passed on `f9ca80ac6fb1ca16701c695e0b93d2d5b7fabecd`: https://app.circleci.com/workflow/60e1b0be-9396-4daa-88ad-2856e1c653fc/job/5e01a815-3f94-4e42-a28e-34e0727c2084.


## 2026-11-09 — CI branch coverage and recovery-plan checkpoint

- Active branch: `fix/commission-reserve-terminal-states`.
- CI configuration correction: the branch is included in GitHub Actions push triggers and the Cloudflare Worker build condition. The existing pull-request base-branch filter was preserved because it matches the PR target branch, while the Worker condition explicitly checks `github.head_ref` for source-branch builds.
- Exact code/config commit `9728734d69acb8cb972d45a9670307ef215723b1`: CircleCI `ci/circleci: verify` = **success**. The configured job includes full Bun tests, local-only D1 migration smoke test, Worker build, server-transport/HTTP-RPC security checks, and production build. This is CI/local-emulator evidence, not hosted or production D1 acceptance.
- Added design-only `docs/P0-MIGRATION-ROLLBACK-RECOVERY-REHEARSAL.md` and linked it from the architecture/execution records. Documentation commit: `f9f8e0f1fd5f24f31c742f34a31d3a88a9f820bd`; no CI result is claimed for that docs-only commit.
- PR #72 remains Draft/open/unmerged and is based on `feat/automatic-referral-settlement-after-fulfillment-20261103`, not the active working branch. Its migrations 0153–0159 use numeric prefixes already occupied by different active-branch migrations. Do not merge or renumber; any selected change requires a reviewed port to new unique migration filenames and a populated-data compatibility plan.
- Next: expand populated legacy fixtures for financially relevant table rebuilds and rehearse interrupted migration/forward repair on disposable local D1. No hosted/production export, restore, migration, merge, deployment, payout, or reserve release was performed.
- Overall completion remains **Baseline pending audit**; no unmeasured hours or percentage added.


### 2026-11-09 — migration-tree and PR dependency refresh

- Fresh active-branch recursive tree: 169 numbered SQL migrations, 162 unique prefixes; six duplicate groups unchanged. The earlier 168/161 count in the 2026-11-08 audit is superseded by this exact tree read.
- PR #72 exact head `4b0eadd8e4f38b6160507a69b445f2ccb481309e` is Draft with CircleCI pending; its base commit `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4` reports CircleCI failure. It is based on PR #70's feature branch, not the active branch.
- PR #72 modifies historical migration 0005 and reuses prefixes 0153–0159 for seven migrations whose prefixes are already occupied by different active-branch migrations. Detailed mapping is recorded in `docs/P0-A-TARGET-BRANCH-CI-MIGRATION-COVERAGE-AUDIT.md`. No merge or migration rewrite is safe.
- Next: preserve the active migration history; select individual changes only after policy/source review and port with new unique migrations plus populated upgrade tests. Recovery rehearsal remains design-only.


### PR #72 head refresh — 2026-11-09

PR #72 advanced during review; latest observed head `23eb216ab40384a82a720030a5f530615b178eb9` has CircleCI pending. Its base `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4` remains CircleCI failure. The previous 4b0eadd8 status is superseded for current-head reporting. Keep PR #72 Draft/unmerged and re-check its changed migration filenames before any future integration review.


### PR #72 latest green-head recheck — 2026-11-09

PR #72 latest observed head is now `6cda297d5b3cb1c14472ef5d27ff97825c7f69ee`; CircleCI reports **success** for that exact SHA. The base commit `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4` remains **failure**. The PR remains Draft and its 91-file diff still includes the historical 0005 modification and 0153–0159 migration-prefix conflicts. The head's green CI does not authorize merge or migration transplant.


### 2026-11-09 — 0133 dependent-ledger preservation regression test

- Added a regression test to `tests/commission-rate-version-migration.test.ts` that compares all rows in every FK-dependent table for the seeded allocation, plus external triggers/views referencing `commission_allocations`, before and after 0133's table rebuild. It also asserts the expected index and clean `PRAGMA foreign_key_check`.
- Commits: initial test `84918348ae7f1adca8031950b77eb5fdcc064f89`; portability correction `fd003c119113d3ed6352ba13cdca0a61f100a793` (current test commit).
- **Verification:** no local Bun execution was possible through the connected GitHub workflow. Exact-head CircleCI status had no result at the time of this note. Test remains **committed / unverified**, not passed.
- Next: wait for exact-head CI; if it fails, inspect the specific assertion/runtime issue and correct it before adding more migration scope.


### 2026-11-09 — 0133 interrupted-migration atomicity coverage

- Added deterministic post-migration failure injection inside the SQLite transaction wrapper and asserted rollback to the pre-0133 schema plus preservation of the exact seeded legacy allocation/reserve rows and clean foreign-key check.
- Test commit: `bd75091091a0630410531fdaad017202d753bc43`; exact-head CircleCI `ci/circleci: verify` = **success**: [workflow/job](https://app.circleci.com/workflow/a02ac673-3d46-46f7-9616-a135dab25d12/job/731ab08b-7d91-4b1d-be87-876418f22e39).
- Combined with the preceding dependent-ledger/schema preservation regression on `fd003c119113d3ed6352ba13cdca0a61f100a793`, this adds test coverage for 0133's child-row preservation, external trigger/view retention, index recreation, and transaction rollback. This remains disposable SQLite evidence, not hosted D1 recovery proof.


### 2026-11-09 — 0134 rounding parity and preview-only write boundary

- Added 10 populated historical gross-amount fixtures around half-up and split remainder boundaries. SQL `commission_rate_restatement_preview_expected_components` output is compared against the BigInt pure calculator for project, aggregate referral, Association, referral-tree target and transaction-referral target; all five rows must reconcile to `balanced`.
- The same fixture preserves an existing 395-minor referral reserve and 5-minor Budget Surplus entry within the 400-minor referral pool, alongside the immutable 1% source allocation.
- Strengthened `tests/commerce-security.test.ts` so the persisted owner preview endpoint can INSERT into exactly two allowlisted preview tables and cannot UPDATE/DELETE; its explicit zero-receivable/zero-cash/zero-beneficiary-payable boundary remains asserted.
- Exact-head CircleCI success: `71157522c9aab4c330a022c88b0b58c47a833371` — [workflow/job](https://app.circleci.com/workflow/1fe3454b-06fa-4bb0-ad63-6bec57a8a688/job/eb71cedc-bbb5-4358-b519-dc81edcee791).
- No historical restatement execution, receivable posting, cash collection, beneficiary payout, production migration, merge, or deployment occurred.


### 2026-11-09 — batch preview privacy and currency-safety guard

- Strengthened `tests/commerce-security.test.ts`: batch historical preview must expose `legacy_unknown` precision, disable minor-unit monetary totals, avoid selecting customer phone/address, and keep collection/settlement disabled.
- Exact-head CircleCI success: `01ca5de0cda34c28c653a86d1dff271f0052ff0d` — [workflow/job](https://app.circleci.com/workflow/af746c25-8605-4022-a931-58d978d81775/job/58f91345-7d26-486a-8c49-eb98b1df532d).
- No production or shared D1 access, historical restatement execution, receivable posting, cash collection, payout, merge, or deployment occurred.


### 2026-11-09 — restatement preview batch rollback and replay test

- Added a transaction-level failure injection at the final preview component. The regression requires zero header/component rows after rollback, then retries the same source/target idempotency key and requires one header plus five balanced components; a duplicate retry must not add rows.
- Code commit: `13688d71e65cfcbd97ea91124ab377f4c80d229e`.
- Exact-head CircleCI was pending when this note was written. The test is committed but **not yet verified**; evidence is limited to the in-memory SQLite harness until CI completes. This does not prove remote D1 concurrency or live RPC race behavior.


### 2026-11-09 — concurrent restatement preview Worker/RPC coverage

- Extended the actual built-Worker HTTP/RPC harness to race two authenticated owner preview POSTs for the same historical USD 1% allocation. Both responses must reconcile; persisted local D1 must contain one preview header and five balanced components.
- Code commit: `9cd99b0cd478faa40f0c00e78b2e32839e6fb017`.
- Exact-head CircleCI `ci/circleci: verify` = **success** for `9cd99b0cd478faa40f0c00e78b2e32839e6fb017`: [workflow/job](https://app.circleci.com/workflow/7c851657-2a57-45ad-a311-d0e3405624e0/job/46c6233b-ce1d-4ca8-9303-e59dfbde2f23). Scope is disposable local Worker/D1; remote/production concurrency remains untested.


### 2026-11-09 — Worker RPC partial preview failure injection

- Added a local Worker/D1 fault-injection case: a trigger aborts insertion of the second preview component after the header/first component path begins. The test requires a safe failure response and zero persisted preview rows before dropping the trigger and continuing to the existing concurrent-success test.
- Code commit: `6179ce693d94627de08e3637b8000043195ebab4`.
- Exact-head CircleCI `ci/circleci: verify` = **success** for `6179ce693d94627de08e3637b8000043195ebab4`: [workflow/job](https://app.circleci.com/workflow/f41fbd04-8a79-422c-ba60-c5cf44d84106/job/c6ff6a76-dea9-411b-8e77-26a84a72c691). Hosted/production D1 remains outside scope.


### 2026-11-09 — Worker RPC lost-acknowledgement retry

- Added a real Worker/D1 integration case: allow the handler to finish and response headers to arrive, discard the response body, then retry the identical request. The durable state must remain exactly one header + five balanced components.
- Code commit: `9225f95ed9db2491e61dd34f6caa60dad3631eae`; exact-head CircleCI `ci/circleci: verify` = **success**: [workflow/job](https://app.circleci.com/workflow/f9eab0ea-2b16-4ec9-88cc-4d7f41f45b81/job/7dee012a-4530-474f-8dd7-a61175dfc198).
- Limitation: this is response-body acknowledgement loss after headers, not a disconnect before headers. Hosted/production D1 remains untested.


### 2026-11-09 — Worker RPC full response loss before headers

- Strengthened the earlier abort-before-response case with a local TCP proxy that forwards the request to the built Worker, waits for the complete upstream response (therefore the handler has completed), and destroys the downstream connection without forwarding response headers or body.
- Retried the exact same owner request and required exactly one preview header, five components, and balanced reconciliation.
- Code commit: `29a1ff00c38646872994a66333fac5ff298b6578`; exact-head CircleCI `ci/circleci: verify` = **success**: https://app.circleci.com/workflow/64d49249-151d-4ef4-b9df-fdf3c04c2ebe/job/3933ca53-683f-4b10-8c9c-a5ca9f259113.
- Disposable local Worker/D1 only. No hosted/production writes.


### 2026-11-09 — D1 hosted-semantics review (no live access)

- Reviewed the actual restatement handler: one D1 `batch()` contains the header plus all five components; failure is caught and the handler reconciles by source/target identity and balanced-view state.
- Cloudflare's Worker Binding documentation explicitly guarantees sequential, non-concurrent execution of batch statements and whole-batch rollback on a failed statement. D1 databases are single-threaded and queue concurrent requests; overload remains a possible operational error. Read replication requires Sessions API for sequential consistency; the inspected handler does not call `withSession()`.
- References: https://developers.cloudflare.com/d1/worker-api/d1-database/ ; https://developers.cloudflare.com/d1/reference/faq/ ; https://developers.cloudflare.com/d1/best-practices/read-replication/.
- This was a source/documentation review only. No hosted D1 or production resource was accessed or modified; live behavior remains untested.
- Confirmed the source allocation's identity/financial facts are protected by migration 0133 immutability triggers; migration 0134 adds unique source/target and idempotency constraints, and the replay path requires a balanced reconciliation state. No custom retry loop was introduced for D1 overload: callers can retry the same deterministic request, but an overload remains a failed request, never a success.
- This was a source/documentation review only. No hosted D1 or production resource was accessed or modified; live behavior remains untested.


### 2026-11-09 — Restatement maximum-safe arithmetic coverage

- Extended the migration SQL-versus-BigInt calculator reconciliation matrix to the maximum safe integer gross minor-unit boundary (9,007,199,254,740,991) and a nearby odd value.
- Replaced fixture split calculations that used potentially unsafe Number intermediates with exact BigInt largest-remainder apportionment, preserving deterministic 50/40/10 tie priority.
- Exact-head CircleCI passed for `0b866b1f629d6123ff744f33f15f2f75d51a988a`: https://app.circleci.com/workflow/f9a56062-763c-43fe-a05a-6f8bc51d7c7f/job/89661795-1400-44c2-8131-cd3fa7c9455d.
- Disposable SQLite test only; no hosted/production database access.


### 2026-11-09 — Preview financial-ledger isolation across retries

- Added before/after snapshots of commission allocations, reserves, both Budget Surplus ledgers, component accruals, referral-tree rewards, transaction-referral rewards, and Association rewards around all USD preview failure, retry, full response loss, pre-header response loss, and concurrent replay cases.
- The integration test now fails if any of those financial ledgers changes during the preview scenarios.
- Exact-head CircleCI passed for `730eb678fa306da83e56400cdd30465e41705ac2`: https://app.circleci.com/workflow/c39dfe5a-bb0c-42ff-96ca-fd1136cb07c9/job/d330d57d-8f3f-4b2a-a385-98be0cf63eaf.
- Disposable local Worker/D1 only; no hosted/production writes or settlements.


### 2026-11-17 — workload secret quarantine replacement protection

- Added migration `0241_agent_workload_secret_quarantine_reject_replace.sql` with a direct `BEFORE INSERT` conflict guard. This closes SQLite `INSERT OR REPLACE` history-reset behavior without relying on DELETE-trigger recursion settings.
- Added `tests/agent-workload-secret-quarantine-replace.test.ts`: replacement must fail while the original identity, status, cleanup-attempt count, last-failure timestamp, and error code remain unchanged; the supported monotonic retry UPDATE remains allowed.
- Extended `scripts/test-d1-local.sh` to require the new trigger in the migrated local D1 schema.
- Commits: migration `717b1fef7c565dc39f23cc5bf9d6f8ae713f74f0`; regression `14f190507d918b083f2e42677b2ab176402cfe97`; local D1 smoke assertion `d78dcca1830e8cd6348e01d13f3cce2c323509c1`.
- Exact-head CircleCI `ci/circleci: verify` passed for `0e1daa8f95987c73279d5fda92b756e87cdcf99d`: https://app.circleci.com/workflow/135f7dbe-3e16-403c-a4a0-1e9425408481/job/d8d35596-1e3c-41ca-8232-0d233c423b85. The branch workflow includes the repository's configured Bun suite and local D1 smoke harness; this is CI/local-emulator evidence, not hosted/production D1 verification.
- No hosted D1, production secret store, credential deletion, key access, payout, merge, or deployment occurred.


### 2026-11-17 — quarantine retry compatibility under replacement guard

- Cross-reviewed the new no-replace trigger against the workload quarantine recorder and found that its prior UPSERT path would be rejected on repeated cleanup failures. The first green run predated adding migration 0241 to that service-level test fixture, so it was not sufficient evidence for this interaction.
- Replaced the UPSERT with an atomic D1 batch: identity-scoped monotonic UPDATE, conditional INSERT only when the reference is absent, and an audit append only when the matching pending record exists. Conflicting identity or already-recovered records fail closed; no replacement is attempted.
- Updated `tests/agent-workload-credential-provisioning.test.ts` to apply migration 0241, so the existing failed-retry/attempt-increment regression now executes with the new trigger enabled.
- Independently exercised the migration and batch SQL semantics with SQLite: first insert, repeated retry, older timestamp monotonicity, REPLACE rejection, and identity-drift rejection passed.
- Exact-head CircleCI `ci/circleci: verify` passed for `c576a531b76686910240451413446607b24f36dc`: https://app.circleci.com/workflow/2020e932-6104-439b-a5c1-cb3dc233bd5b/job/bd9abcd1-c860-414e-9752-23edc9f9801c.
- No hosted D1, production secret store, credential deletion, key access, payout, merge, or deployment occurred.


### 2026-11-17 — verifier secret quarantine parity and retry accounting

- Added migration `0242_agent_verifier_secret_quarantine_guards.sql` to make verifier quarantine identity immutable, retain history, reject deletion/replacement, and prevent retry/recovery regression.
- Reworked verifier quarantine recording from UPSERT to an atomic identity-scoped UPDATE + conditional INSERT + audit append, matching the workload quarantine's replace-safe semantics.
- Updated verifier cleanup retry handling: failed secret deletion now durably increments retry metadata and appends a quarantine-failure audit event; it does not emit a recovery event or mark the record recovered.
- Added dedicated SQLite coverage for initial insert, repeated retry, monotonic timestamp behavior, replace rejection, identity immutability, no-delete retention, and terminal recovery state. Updated the verifier integration suite to apply migration 0242 and assert retry metadata/audit behavior. Extended local D1 smoke checks for all four verifier guards.
- Exact-head CircleCI `ci/circleci: verify` passed for `17c0f388a25289bbec8a7640da9033835dbcbca8`: https://app.circleci.com/workflow/705b91c2-9ab4-4d8f-ae19-2a2f9634e68b/job/770e3c46-01d5-42de-be9a-361eeb437196.
- Provider/production secret-store execution, hosted D1 migration, key custody recovery, and deployment remain untested and unauthorized.


### 2026-11-17 — verifier quarantine recovery audit atomicity

- Added a failure-injection regression for the verifier recovery path: the secret-store delete can succeed, but a deliberately rejected recovery-audit append must roll back the D1 status transition and leave the quarantine row pending with no recovery audit.
- The same test removes the injected audit failure and retries; the idempotent delete is invoked again, the row transitions to recovered, and exactly one recovery audit is present.
- Exact-head CircleCI `ci/circleci: verify` passed for `57bb91aaf98958a60c64e54098e65e644c1cfd21`: https://app.circleci.com/workflow/cf3ef5f4-f9da-416b-bdeb-8c3191034f31/job/11bddc62-17e0-4660-8b47-c43c65df28e9.
- This is SQLite-backed service-test evidence, not provider secret-store or hosted D1 verification.


### 2026-11-17 — quarantine recovery chronology invariant

- Added migration `0243_agent_secret_quarantine_recovery_time_guard.sql` to both quarantine families. A transition to recovered is rejected if its recovery timestamp predates the durable first-failure timestamp.
- Added SQLite regression coverage for workload and verifier quarantine tables: invalid earlier timestamps are rejected, while a timestamp equal to the first-failure time is accepted. Applied migration 0243 in both service integration fixtures and extended the local D1 smoke harness to require both trigger names.
- Exact-head CircleCI `ci/circleci: verify` passed for `309a1093a54788f0981aac24d93a3702721801ba`: https://app.circleci.com/workflow/ae0ba79d-b1b8-462f-be9c-cc24ee4ef2cb/job/b54a24a4-3773-4c00-97be-586420337251.
- Hosted D1 remains unverified; no production secret-store, key custody, payout, merge, or deployment action occurred.


### 2026-11-17 — scheduled quarantine cleanup and concurrency fencing

- Added migration `0244_agent_secret_quarantine_cleanup_leases.sql` and shared lease helpers. Workload and verifier retry services now claim a per-reference lease before deleting; live claims return `in_progress`, expired claims can be reclaimed, and release is fenced by a random lease token.
- Added a bounded cross-family scheduled cleanup coordinator (maximum 25 oldest pending records per pass), deterministic hashed idempotency keys, trusted server-side actor validation, and per-record failure isolation.
- Added an explicitly disabled-by-default Worker scheduled path gated by `SWENETR_AGENT_SECRET_QUARANTINE_RETRY_ENABLED=true`, D1, owner identity, and envelope-key bindings. No cron trigger, production flag, hosted migration, or deployment was enabled.
- Tests cover lease contention, expiry, stale-release fencing, invalid lease inputs, a concurrent workload retry proving only one delete call occurs, and scheduled recovery across both secret families with isolated failure handling.
- Exact-head CircleCI `ci/circleci: verify` passed for `ecb07b88e632e8bcd1534c3eabd2ebfd5ad290e2`: https://app.circleci.com/workflow/5f143824-1f1c-4ebd-add7-394e4c9baccf/job/4ff64e1b-4e64-456c-beaa-39dcb94361da.
- Hosted D1, production Secrets Store, cron activation, and long-running lease heartbeat remain unverified.


### 2026-11-17 — verifier retry concurrency parity

- Added the matching verifier integration race test. It holds the first verifier secret deletion in flight, invokes a competing retry for the same credential, and confirms the competitor receives `in_progress`, only one delete occurs, one recovery audit is committed, and the lease is released.
- Exact-head CircleCI `ci/circleci: verify` passed for `a2e8a8f092ea5a0d44d2cc0b17bb5572b4b56255`: https://app.circleci.com/workflow/5c14df1f-e70d-4ac6-a0f0-e5b13c5694da/job/ceb44091-b680-42bd-885d-11fe952d110d.


### 2026-11-17 — lease hardening and scheduler fairness follow-up

- Changed cleanup lease persistence to store only the SHA-256 digest of the random lease token; release hashes the presented token and remains fenced against stale workers.
- Scheduled selection now excludes live leases, preventing a long-running cleanup from repeatedly occupying the oldest-candidate slots. Each pass also prunes expired lease rows left by interrupted workers.
- Added regression coverage for live-lease fairness, stale lease pruning, and token hashing at rest; SQLite SQL/upsert semantics were separately exercised. Latest exact-head CircleCI for `230e09a1046b3dc9b4c450f67c269dec80d3858f` remains pending; do not mark this latest set fully verified until it completes.


### Scheduled quarantine cleanup service-principal audit attribution — 2026-11-17

- [x] Corrected scheduled secret cleanup audit attribution: automated retries now write `service` principal events using the stable `swenetr-agent-secret-quarantine-cleanup` identity instead of impersonating the project owner as a user.
- [x] Removed the scheduled cleanup dependency on `SWENETR_OWNER_USER_ID`; the independent feature flag and D1 binding remain required; scheduled deletion uses key-independent envelope deleters.
- [x] Propagated the principal type to both quarantine-failure and recovery audit events; manual retry behavior defaults to `user` and is unchanged.
- [ ] Full CircleCI verification for this follow-up is pending; hosted D1 and production secret-store behavior remain unverified.


### Long-running scheduled cleanup lease clock — 2026-11-17

- [x] Refresh the cleanup timestamp immediately before each sequential secret-store attempt so later candidates cannot receive a lease expiry calculated from the beginning of a long batch.
- [x] Extend the coordinator integration test with a controlled clock advance and assert lease expiries track each attempt (`320`, then `520` seconds) rather than reusing a stale timestamp.
- [ ] Full CircleCI verification is pending; this test has not yet been executed locally because Bun is unavailable in the current environment.


### Post-lease quarantine state revalidation — 2026-11-17

- [x] Re-read the quarantine status after acquiring the lease and before deleting the external secret, preventing a stale pre-lease read from triggering a duplicate delete after a previous worker completed and released its lease.
- [x] Added workload and verifier regression coverage for the stale-read/already-recovered case; both assert that the secret deleter is not called.
- [ ] Full CircleCI verification remains pending; no local Bun execution is available in the current environment.

- [x] Extended scheduled integration coverage to assert service-principal attribution and retry-attempt persistence for both workload and verifier delete failures.


### Key-independent scheduled deletion adapters — 2026-11-17

- [x] Scheduled cleanup uses `D1AgentWorkloadSecretEnvelopeDeleter` and `D1AgentVerifierSecretEnvelopeDeleter`; deleting envelope rows does not require root-key loading or decryption.
- [x] The scheduled gate now requires only the independent feature flag and D1 binding. Cleanup remains possible during root-key configuration outages.
- [x] Both retry deleter interfaces explicitly require idempotent deletion; D1 `DELETE` by credential reference is repeatable.
- [ ] CircleCI verification remains pending; no production schedule, deployment, or hosted D1 migration was activated.
- [x] Added a focused adapter test proving both D1 envelope deleters remove rows without key material and remain idempotent on repeated deletion.


### Confirmed D1 deletion result — 2026-11-17

- [x] Both key-independent deleters now require `success === true` and a valid affected-row count of `0` or `1` before resolving. A failed, malformed, or ambiguous D1 result remains a cleanup failure and cannot mark quarantine as recovered.
- [x] Applied the same confirmation check to the key-backed envelope stores used by interactive provisioning/revocation paths.
- [x] Added regression coverage for unconfirmed D1 results in both workload and verifier deletion adapters.
- [ ] Full CircleCI verification remains pending; no hosted D1 execution or production activation has occurred.


### Fail-closed D1 result handling — 2026-11-17

- [x] Cleanup lease claims/releases now require an explicit successful D1 result and a valid affected-row count; ambiguous writes throw instead of being treated as contention or success.
- [x] Scheduled cleanup now validates expired-lease pruning and candidate selection results, preventing a failed read from being reported as an empty successful batch.
- [x] Added regression tests for failed lease mutations and failed candidate selection, and updated the D1 test adapter to return the full success shape.
- [ ] CircleCI remains pending; no local Bun run or hosted D1 verification has been completed.


### Recovery plus audit atomic-result verification — 2026-11-17

- [x] Workload and verifier retry services now validate both D1 batch results: the quarantine status transition and its audit-event insert must each be explicitly successful with valid affected-row counts.
- [x] A recovered status update without its corresponding confirmed audit event is treated as an unconfirmed operation, not reported as successful recovery.
- [x] Added regression coverage for the missing-audit-result case across both secret families.
- [ ] Full CI and hosted D1 verification remain outstanding.
- [x] Made the recovery audit insert fail the same D1 batch when the preceding state transition did not affect exactly one row, preventing a committed recovered status without its audit event.

## 2026-11-19 — Shared exact settlement read-back boundary

- Extracted the owner API's exact persisted settlement verifier into a commerce-domain module and wired both materialization replay and owner audit through the same context-bound verifier.
- Added focused tests for committed header/policy identity, exact beneficiary facts, and missing/extra/mislinked reclassification rows.
- Verified by source inspection that the API now supplies allocation, order, reserve, currency and policy context at all three call sites.
- Tests have **not** been executed. CircleCI for code commit `7459a1b7719fdc11b07d8cc78c481b3958957a98` is pending; GitHub Actions reports no associated runs.
- No commission percentages, referral distribution rules, historical snapshots, reserve states, reward states, balances, payouts or production data changed.
- Next dependency-ready task: add populated D1 lifecycle coverage for fulfillment snapshot → preview → materialization → lost-ack/retry replay → exact owner audit. Preserve the existing open owner decisions on held-edge availability and horizontal indivisible residual handling; do not infer either rule.

## 2026-11-19 — Populated SQLite read-back/replay coverage extended

- The post-fulfillment V2 regression now verifies the exact persisted settlement through the same read-back module called by owner materialization replay and owner audit.
- Added a lost-ack scenario: duplicate atomic writer rejected; exact persisted read-back confirms the first commit is intact. The existing rollback injection and held-reserve checks remain.
- The verifier is shared by all three owner API call sites (initial materialization verification, replay, and owner audit).
- Tests remain **not executed**. CircleCI for code commit `12761d711452fb55256c4886e7ceadea2ecd533e` is pending; no GitHub Actions run is associated.
- Remaining P0: invoke the actual authenticated server-function lifecycle against an isolated local D1/Worker test binding. Do not mistake this populated SQLite domain regression for that full API acceptance.

- Added verifier regressions for horizontal referred-to merchant identity and Budget Surplus reason identity; commit `f7ed799`. Authored only; not executed.

- Hardened exact reclassification verification to include rows linked by allocation, settlement, or reserve, then added a regression for a matching settlement/reserve row with a mismatched allocation ID. Commits `0a85907` and `8f14274`. Authored, not executed.

- Extended settlement read-back to query by each expected immutable destination ID in addition to allocation/order/reserve linkage; added tests for rewritten allocation+order identity and explicit SQL binding scopes. Commits `43e5969` and `24ba6e7`. Tests authored, not executed.


## 2026-11-19 — Owner V2 referral settlement transport contract checkpoint

- **Active branch:** `fix/commission-reserve-terminal-states`
- **Commit:** `d3e0d167686a9f054c95eb7071a8f90be45cee99` (transport contract change; documentation commit follows)
- **CI:** CircleCI `ci/circleci: verify` = `failure`; observed status target: `https://app.circleci.com/workflow/948847ff-46e8-4149-9db6-6d70f7a750b2/job/90ac12b2-e58b-4db4-963b-dafe6a9f840e`. Failure log not available through the current repository status response; no root cause asserted.
- **Verified source change:** the generated transport contract now includes the three owner-only V2 referral settlement functions. This is not an authenticated lifecycle test.
- **Tests actually executed in this environment:** none. Existing focused and SQLite lifecycle tests remain authored only.
- **Open critical gap:** no populated D1/Worker test yet drives authenticated fulfillment snapshot → preview → materialization → lost-ack replay → owner audit.
- **Safety boundary:** V2 remains the active target; V3 is not activated. No reserve release, reward payout, live-currency movement, deployment, or production migration occurred.


## 2026-11-19 — V2 Worker/D1 lost-ack lifecycle regression

- **Correction to earlier checkpoint:** the existing `scripts/test-http-rpc-security.mjs` already includes a real built-Worker + isolated local-D1 authenticated lifecycle for V2 owner preview, materialization, concurrent exact-once creation/replay, and owner audit. The remaining gap was specifically a first-materialization dropped-ack replay on the same V2 vertical case.
- **Authored change:** `a39f566` extends that case through owner evidence preview → first materialization whose completed response is discarded → replay returning the committed result → owner audit confirming conservation and held-only financial boundaries.
- **Execution:** not executed in this environment. CircleCI's prior status on `d3e0d16` was failure; the available status endpoint did not expose logs. The new run for `a39f566` is pending: [CircleCI job](https://app.circleci.com/workflow/9c5546ee-78c9-42d4-aebd-15c15c1efcaf/job/6bce73a9-f57b-40b4-9456-aa0de8a9059a). No GitHub Actions run is associated with this commit. Do not infer success until CircleCI completes.
- **Scope:** isolated local test database only. No production migration, deployment, V3 activation, reserve release, payout, or live-currency movement.


## 2026-11-19 — D1 attribution-trigger regression extension

- Added actual Worker/D1 attempts to rewrite the committed V2 vertical beneficiary and horizontal referred-to merchant; each must fail with the migration 0249 immutable-attribution trigger error.
- Commit: `c75fd2b`. Test authored only; no local execution capability was used.
- CI for the preceding lost-ack commit remains the only observed run at this checkpoint; the latest D1-trigger extension has no status result yet. No production or hosted database was touched.


## 2026-11-19 — Stronger V2 owner audit acceptance

- Tightened the Worker/D1 vertical lost-ack regression to verify the committed header, exact beneficiary and child identity, depth, amount, held status, component conservation, and all held-only financial-boundary flags.
- Added a D1 state snapshot comparison immediately before and after the owner audit; any mutation to the settlement/reserve state now fails the test.
- Commit: `5d61dfa`. Test authored, not executed locally. CI result must be checked independently; no test success is inferred from source changes.


## 2026-11-19 — Multi-hop horizontal owner-audit identity

- Strengthened the existing A → B → C V2 audit assertion to require the two exact horizontal attribution pairs (A credited for referring to B; B credited for referring to C), each held at the expected amount, while C remains excluded as executor.
- This complements the D1 state assertion and prevents an aggregate-only audit from masking a wrong beneficiary path.
- Commit: `017c0dd`. Authored, not executed locally.


## 2026-11-19 — Deep geometric weighting / operational evidence boundary

- Added a pure weighting regression for a 2,049-account chain, checking the exact (2^{2048}) BigInt weight and full pool conservation.
- Confirmed by source inspection that V2 weighting uses BigInt powers of two with no algorithmic depth cap; separately, both ancestry readers enforce `MAX_OPERATIONAL_REFERRAL_ANCESTRY_EDGES = 1024` as a fail-closed service read/CPU budget. The 1,024 limit is therefore operational, not a different commission-weight rule. It remains an explicit architecture boundary rather than being silently described as end-to-end unlimited ancestry.
- Commit: `516b200`. Test authored, not executed. Any proposal to lift or redesign the operational read budget must preserve complete terminal evidence and protection against unbounded request cost.


## 2026-11-19 — Exact operational ancestry budget boundary

- Added paired resolver regression coverage: 1,024 verified edges are accepted in full; 1,025 edges fail closed. This documents the current operational read budget without truncating or partially rewarding a path.
- Commit: `03f3dce`. Authored, not executed.


## 2026-11-19 — V2 vertical/horizontal pool independence

- Added two versioned-plan regressions: (1) a sole verified customer or merchant vertical path receives the vertical pool while the horizontal merchant path independently receives its pool; (2) when both vertical paths are absent, only the vertical component moves to Budget Surplus and the horizontal pool remains assigned to its verified merchant recipient.
- These cases explicitly guard V2 against cross-channel redistribution. V3 remains inactive and unchanged.
- Commit: `ee7c418`. Tests authored, not executed.


## 2026-11-19 — New-order weighting version snapshot verification

- Extended the actual Worker checkout/fulfillment fixture to assert that a newly placed order snapshots `registration-tree-v1-child-double-parent` (the final root-to-nearest 1:2:4 rule) and that its commission allocation copies the same immutable version.
- Source inspection confirms the current `placeOrder` writer explicitly binds `REGISTRATION_TREE_RULE_V1`. Migration 0161's comments refer to an earlier rollout state ("current writer v2"); the migration was not edited because applied migrations are immutable. The new integration assertion guards runtime behavior.
- Commit: `5fb0738`. Authored, not executed.


## 2026-11-19 — Maximum horizontal journey boundary

- Tightened the maximum stockout-route attribution case: the supported four-hop chain (original merchant plus three reroutes) credits exactly its four origin merchants and excludes the final receiving/executing merchant; a fifth hop remains rejected.
- Commit: `b255b51`. Test authored, not executed.


## 2026-11-19 — Referral tree version test naming

- Clarified the attribution planner test names: V1 is the final 1:2:4 root-to-nearest policy; V2 is the retained historical 4:2:1 snapshot algorithm. Numeric assertions remain unchanged.
- Commit: `e67bff0`. Test authored, not executed.


## 2026-11-19 — Horizontal availability correctness fix

- Source audit found that current-policy horizontal route availability was being inferred from the presence of route hops, even if every prior merchant failed the persisted eligibility rule (minimum three completed sales, exact verified canonical identity, and the per-stockout-episode entitlement cap).
- This could misclassify the horizontal channel as available for historical channel-fallback allocations. Current-policy availability now requires at least one validated eligible beneficiary; incomplete/unknown evidence fails closed. Explicit legacy allocations keep their previous route-presence semantics only when no current decision rows exist.
- Added focused unit coverage for all-ineligible, partially eligible, malformed evidence, and legacy behavior.
- Commits: `2c1db8a`, `873146f`, `340fe24`, docs `75fe2fe`. Tests authored, not executed. No commission percentages, V2 independent-pool behavior, held balances, or payout states changed.


## 2026-11-19 — Settlement-preview availability propagation

- Follow-up source trace found the owner settlement preview still inferred horizontal availability from non-empty fulfilled journey hops, bypassing the corrected eligibility result. Replaced that inference with `horizontalEligibility.transactionAvailable`.
- The eligibility decision is now consistently used by both fulfillment-time channel selection and later settlement preview/reconciliation. This matters for the historical V1 fallback policy; V2's independent vertical/horizontal pools remain unchanged.
- Commit: `feaa205`; documentation: `a9bd451`. Tests authored, not executed.


## 2026-11-19 — V2 referral settlement and stockout lifecycle source audit

- Reviewed the exact branch head `f85dc42c0a696a59be76f699e8671f2c40a4e386` across the V2 fulfillment preflight, immutable vertical evidence snapshot (migration 0248), horizontal eligibility decision ledger (0162–0164), settlement evidence loader, allocation planner, destination projection, atomic settlement writer, exact materialization read-back verifier, held-reserve reconciliation and owner API audit.
- **Source-observed protections:** V2 vertical ancestry is captured as an order/allocation/principal/policy-bound SHA-256 snapshot in the fulfillment batch; preview/replay/audit load that snapshot rather than current tree edges. Missing, duplicate, cross-bound or digest-invalid snapshots fail closed. V1 retains its historical loader; separately enrolled V3 remains gated and is not enabled.
- **Source-observed settlement protections:** the owner writer batches the preparing header, reserve reclassification rows, held beneficiary rows and Budget Surplus rows, then commits the header atomically. The API verifies exact persisted destinations after the batch and on replay; a failed/lost acknowledgement is accepted only after exact read-back. Owner audit re-verifies materialization before checking the full reserved-pool conservation and held-only statuses. No reserve release or payout path is invoked.
- **Source-observed horizontal lifecycle protections:** three-sales/exact-canonical eligibility, immutable decision evidence, per-episode three-entitlement sequence, uniqueness under stale concurrent counts, explicit restock closure/new episode, durable paired notifications, ordered reroute attempts, final listing hide and maximum four hops (origin plus three reroutes) have focused migration/ledger tests.
- **Tests authored in repository:** V2 snapshot/reversal/lost-ack/atomic rollback tests; exact destination read-back tests; owner audit tests; horizontal entitlement concurrency/replay/restock tests; notification and reroute lifecycle tests. These are source artifacts, not execution results.
- **Remaining acceptance gap:** no Bun test execution, full populated project SQLite migration run, authenticated Worker/D1 V2 API lifecycle test, or exact-head green CI result is evidenced in this environment. The V2 test currently demonstrates post-fulfillment edge reversal; the specific held-at-fulfillment → later-verified race remains a required dedicated populated-database regression. Existing historical V2 orders without a fulfillment snapshot intentionally fail closed and have no approved automatic backfill path.
- **Operational boundary:** weighting uses unbounded BigInt powers of two, while ancestry readers currently stop at 1,024 verified edges and fail closed at 1,025. This is documented as a service/resource ceiling, not a commission-weight rule; it remains a practical scalability constraint to resolve without silently truncating ancestry.
- **CI at this checkpoint:** `ci/circleci: verify` = `pending`. No GitHub Actions run was returned for this commit. No tests are marked passed, and no code, financial record, production setting, V3 flag, payout or reserve state was changed by this audit.
