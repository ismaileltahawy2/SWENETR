# Current controlling work order — full-backlog closure reset, 2026-12-12

This checkpoint supersedes earlier priority queues and branch-status statements wherever they conflict. It does not authorize new product scope, a new branch, a new migration path, a merge, deployment or any production financial operation. This document remains the sole active dependency-ordered work queue; the Master Plan remains the vision, the Execution Register the cumulative evidence ledger, Error Triage the defect index, and the Knowledge Base Index the source/navigation authority.

## Current audit checkpoint — 2026-12-12

- Active integration branch: `integration/issue-202-218-architecture-20261203`; exact current head `3fd11da15f8335962c788e02ee1e299731e10f86`. PR #238 remains Draft/open/unmerged against `fix/shared-commission-payer-split-20261124`. PRs #202/#218 remain preserved Draft/open histories; PRs #240/#241 remain separate Draft/open correction branches. No merge, rebase, retarget, cherry-pick, force-push or branch deletion is approved.
- Exact tree inventory at the current head: 1,874 paths / 1,736 files / 138 directories; 371 numbered SQL migrations through 0386; 305 files in `tests/` (303 `.test.ts`); 177 Markdown files in `docs/`; 396 in `src/`; 427 in `packages/`; 18 in `scripts/`; seven GitHub Actions workflows.
- Latest source corrections include terminal stockout replacement-listing restock classification; the migration 0378 orphan identity trigger removal and real canonical event-ledger fixture correction; partial-cancellation pre-batch failure assertions; and the read-only V4 journal audit expansion to scan table references even when projection row identity fields are malformed, with regression coverage for those rows; the audit now also rejects referral journal candidates with unsupported unit-domain discriminators; migration 0386 now rejects missing horizontal-eligibility snapshot fields with null-safe comparisons; route and eligibility evidence readers now fail closed on unsuccessful D1 result envelopes.
- Focused static inspection of REPLACE guards 0372–0375, 0377–0380 and 0382–0384 compared their predicates with the known unique conflict keys in the corresponding stockout, cancellation, pending-finance, canonical-ledger, order/product, association, canonical identity and user tables. No specific missing conflict key was established in that pass. This does not establish complete schema-wide coverage or runtime behavior.
- **Verification hold:** all nine GitHub Actions job guards remain active across seven workflows. No Bun tests, lint, typecheck, build, D1 replay/rollback/backup, Worker/HTTP-RPC or Android acceptance is claimed for the current head. The latest source/test commits are authored regression changes, not executed evidence. The current source/test baseline is `3fd11da15f8335962c788e02ee1e299731e10f86`; subsequent commits in this update are documentation-only. Do not remove no-test guards or start verification until the comprehensive static review is closed and the owner explicitly authorizes the verification phase.
- The current static review remains open. `main` remains a historical/incomplete branch and is not the active development baseline. Do not use it to overwrite or reset the integration line.
- No production D1 migration, deployment, commission activation/collection, funding, promotion, reserve release, settlement, payout, wallet transfer, FX write or publication is authorized.


This checkpoint supersedes earlier priority queues and branch-status statements wherever they conflict. It does not authorize new product scope, a new branch, a new migration path, a merge, deployment or any production financial operation. This document remains the sole active dependency-ordered work queue; the Master Plan remains the vision, the Execution Register the cumulative evidence ledger, Error Triage the defect index, and the Knowledge Base Index the source/navigation authority.

## Current audit checkpoint — 2026-12-09

- Active integration branch: `integration/issue-202-218-architecture-20261203`; PR #238 remains Draft/open/unmerged against `fix/shared-commission-payer-split-20261124`. PR #202 and #218 remain preserved Draft/open histories; no merge, rebase, retarget, cherry-pick, force-push or branch deletion is approved.
- Latest inspected review baseline: `bddd7794d6f353e4a57880d70a3a95137048f8aa`. This is a source/documentation review checkpoint, not an accepted build or tested release.
- Exact tree inventory: 1,778 paths / 1,640 files / 138 directories; 333 numbered SQL migrations through 0348; 252 files in `tests/`; 391 in `src/`; 427 in `packages/`; 18 in `scripts/`; seven GitHub Actions workflows. The recursive tree was not truncated.
- Source corrections since the earlier checkpoint: migrations 0341–0344 enforce deterministic 50/10/20/20 tie ranking and exact TAHAWY cancellation/activation arithmetic; 0345/0346 preserve immutable guest-order email/phone snapshots; 0347/0348 implement challenge/evidence and exhausted-attempt guards. The guest claim server handlers and bilingual account flow exist, but delivery provider configuration and D1/Worker runtime acceptance remain open. Order idempotency binds the email and merchant dashboard redacts it.
- Additional static cleanups: the adaptation scanner now distinguishes executable imports of the legacy commerce facade from plain-text export-surface contract checks; unrelated copied Budget Surplus helpers were removed from the FX API module. Neither change has been tested or built.
- **Verification hold:** all nine GitHub Actions job guards across seven workflow files are active with `if: false # [NO-TESTS-HOLD]`. The earlier source workflow failed at the adaptation scan false positive; the scanner correction followed. The earlier Android ARM64 run failed during Bun 1.4.5 download (curl exit 56) before dependencies or checks. Neither is a product test result. CircleCI excludes this branch; its green status context is not accepted. No Bun tests, lint, typecheck, build, D1 replay/rollback/backup, Worker/HTTP-RPC, production build or Android acceptance is claimed.
- The current comprehensive static review is still in progress. Do not remove the no-test guards or start verification until all identified source, route, migration, workflow and documentation defects are reconciled and the owner explicitly authorizes the verification phase.
- `main` remains a historical/incomplete branch and is not the active development baseline. Do not use it to overwrite or reset the integration line.

## Current source-review disposition

- Migration 0341 corrects a false rejection in the 0340 horizontal pool tie predicate. The independent pool conservation guard continued to reject over-allocation; the defect was that a valid 50/10/20/20 allocation could be rejected when vertical and horizontal remainders tied. For an 8-minor-unit commission the expected components are project 4 / Association 1 / vertical 2 / horizontal 1.
- Migration 0342 binds remaining and incremental-cancelled v3 TAHAWY buyer shares to exact 1.25% of their own gross values, using decimal-text recursive arithmetic; old non-v3 NULL-version adjustments remain compatible.
- Migrations 0343/0344 bind every existing-order 0-to-1 gate activation to exact 1.25% TAHAWY buyer and seller shares, the conserved 2.50% total, and the exact supported payer-rule version.
- The default-closed order gate update guards were statically rechecked. Commission snapshots cannot be added through UPDATE while `commission_snapshot_required=0`; only the validated one-way activation path is permitted.
- Order placement reads the launch switch only from the protected Worker binding. The client flag is compared against that value to reject stale pages; the storefront's public status endpoint reads the same binding with `Cache-Control: private, no-store`, and the UI gates its preview on that result.
- V4 referral source pools remain independent. A missing horizontal path routes only to horizontal Budget Surplus; a verified absent vertical side may transfer only within the vertical two-sided mechanism; unverified evidence remains held. Association remains distinct from TAHAWY and excludes both transaction principals.
- The integrated gate fixture now extracts the order-gate trigger section from migration 0316, validates both slice boundaries and the V5 insert guard, uses `commission_basis_minor=0` as the modern OFF sentinel, and composes 0339 with 0343/0344. A separate focused fixture also executes the real 0316 basis-default trigger and proves modern idempotent OFF rows keep zero while legacy non-idempotent rows initialize to gross. Its isolated 0332-only fixture is explicitly labelled as testing only the idempotency-scoped basis predicate, not full migration replay.
- The HTTP/RPC route rejection fixture now compares journey hop and event counts as well as inventory, order, intent and journey status, so a write hidden behind an unchanged `resolved` status is also detected. The merchant rejection case also sends a spoofed customer principal; buyer identity must come from the authenticated session, not request fields.
- These are source and authored-regression findings only. None of the new tests or migrations has been executed.
- **P0 — owner decision resolved; guest-order claim source implementation added, runtime acceptance open.** The owner selected option 2 on 2026-12-09: retain guest checkout and permit later account linking only after proof of ownership of the phone number or email recorded on the order. Migrations 0345/0346 preserve immutable contact snapshots; migration 0347 adds expiring challenge rows, append-only claim evidence and a guarded one-way `customer_user_id: NULL -> customer ID` transition. `guest-order-claim.functions.ts` implements authenticated customer issuance/verification, and the bilingual `/account` screen exposes the request/verification workflow without accepting the contact value from the user with HMAC digests (including rate-limit keys), an eight-digit CSPRNG code, expiry, five-attempt ceiling, IP/account/order/destination rate limits, resend cooldown, prior-challenge invalidation, one-active-challenge-per-order index, same-user cooldown recovery, generic issuance acknowledgement and an internal delivery service binding. The optional `GUEST_ORDER_CLAIM_DELIVERY` service binding and `SWENETR_GUEST_ORDER_CLAIM_PEPPER` secret fail closed when absent. No real provider is configured. `tests/guest-order-claim-contract.test.ts` now contains static source assertions and an isolated SQLite migration-trigger fixture, but neither has been executed; the migration and handlers remain unverified. Verify D1 `batch()`/`changes()` behavior, trigger adversarial cases, provider acceptance semantics and HTTP/RPC transport before enabling delivery. Fulfillment still rejects NULL customer identity; keep the provider binding absent until these gates pass.

**User-directed verification rule:** Keep Bun, D1, HTTP/RPC, Worker, build and Android verification held while known source/fixture corrections remain. Do not start or rerun verification merely because a workflow was triggered; only re-enable it after source corrections are complete and the user explicitly authorizes the final verification. All skipped checks remain unaccepted.

## Strict execution order — close existing work before any expansion

### Repository hygiene checkpoint — 2026-12-07

- Replaced the inherited template instructions in root `AGENTS.md` with SWENETR-specific source authority, financial invariants, migration safety, testing and release rules.
- Reorganized 29 superseded policy, planning, audit and historical report documents under `docs/archive/historical/`. Their former paths are small compatibility pointers; the original contents remain preserved. The cumulative daily log is preserved separately and its active path is now a concise status dashboard.
- Added archive navigation and updated the Knowledge Base Index, archive register, README and this work queue to distinguish current authority from history.
- Closed only empty test-placeholder issues #221 and #222 as `not_planned`. All substantive PRs/issues remain open pending exact branch ancestry, file-diff and dependency review; no bulk closure was performed.
- No code, test, SQL migration, production data, financial ledger, source branch or product route was deleted or altered by this cleanup.

### P0 — restore one exact, trustworthy integration baseline

1. Keep the existing integration branch as the sole active reconciliation line. Preserve #202 and #218 source history and #238 integration history. Do not branch, merge, rebase, retarget, cherry-pick or bulk-close PRs as a substitute for file-level review.
2. Finish the mission-cancellation revision-domain repair. Migration 0214's post-fence quiescence counter is `agent_mission_cancellation_source_revisions`; migration 0216's request-creation race counter is `agent_mission_cancellation_request_source_revisions`. They are intentionally separate. The short-lived incorrect revision-counter change has been removed; migration 0337 in the current tree is the separate pending-commission-vault insert-guard migration and does not own either revision counter. Keep the regression tests that exercise different values in both counters and prove the finalization guard binds only to the quiescence counter.
3. Run the focused mission-cancellation tests first, then the complete `bun test tests/*.test.ts` suite on the exact source/test SHA. Acceptance requires **zero failures**, not a raised timeout, skipped file, test deletion, relaxed trigger or altered expected value. Then run FNF, FNF React and Quanta package tests.
4. Run UI contract, adaptation contract, lint and TypeScript checks on the same SHA. Record step-by-step logs and exact commit identity.

### P0 — complete migration and database acceptance

5. Static filename/trigger review is now recorded for all eight repeated-prefix groups (0116, 0117, 0118, 0119, 0122, 0123, 0218, 0268): the material same-name transitions are lexical and explicit (0118→0119 notification-scope replacement; 0122 Association eligibility replacement; 0123 referral reserve-cap and stockout route guard replacements; 0218 z-retirement bridge before 0335 bounded guards). The active tree has 332 numbered migrations through 0347. Complete the remaining full migration-lineage and runtime audit without renaming/backfilling historical migrations or inferring omissions from prefix gaps. Preserve the archived 0300 artifact and active 0252 held-component origin.
6. Prove clean D1 replay, populated legacy upgrade, second-apply idempotency, exact `d1_migrations` ledger equality, `PRAGMA foreign_key_check`, effective indexes/tables/triggers/views, append-only guards and rollback behavior. Run interrupted-migration recovery and backup/restore rehearsals. The Bun SQLite compatibility helper is not D1 evidence.
7. Keep the D1 harness local-only. Confirm the exact Wrangler config and prove there are no remote/preview writes. No production D1 migration is part of this queue.

### P0 — Android and hosted runtime acceptance

8. Complete the full DroidRunner/Termux verification on the same exact SHA: install locked dependencies using the Android-supported flags, UI/adaptation checks, lint, typecheck, every test, and the local D1 harness. Require exit code 0 and preserve the raw report. Do not treat the open Issue #215, pending runner, CircleCI alone, or prior SHA results as device acceptance.
9. Complete Worker build, server-function transport, currency-precision runtime, HTTP/RPC security, and production build. Where actual D1/Worker behavior or concurrency is not exercised by the existing pipeline, run isolated disposable D1/Worker integration and browser E2E; source and SQLite-only tests cannot substitute.

### P1 — complete already-built commerce and financial domains

10. Commerce lifecycle: verify authenticated role boundaries, seller-approved price snapshots, order idempotency, stock reservation/concurrency, fulfillment atomicity, partial cancellation and stock restoration, durable order history, and compensation/reversal invariants.
11. Commission lifecycle: preserve the owner-approved 2.50% total payer split (1.25% buyer + 1.25% seller) independently from the 50/10/20/20 destination split. Gate OFF must not create commission previews/snapshots or allow fulfillment to bypass the pending-vault boundary; gate opening must act on the same existing order. Verify canonical ledger source digests and complete pending destination evidence.
12. Referral/Association/TAHAWY: preserve independent vertical 20% and horizontal 20% pools; missing verified recipients and indivisible remainders go to their own Budget Surplus component, never across channels; unverified evidence remains held. Exclude both transaction principals from referral/Association awards. Keep Association distinct from TAHAWY. Finish V4 pending persistence/replay/audit and exact unit conservation before any promotion or posting.
13. Stockout and route journeys: close the existing exact-canonical-identity, three-real-fulfilled-sales eligibility, ownership, out-of-stock episode, notification, reroute-cap, journey/terminal-hop, attribution and fulfillment-evidence contracts. Do not create new active routes or route features while existing route gates are incomplete.
14. Agent control plane: close persistent-task state transitions, exact-scope approvals, leases/fencing, effect-attempt authorization, independent verification, secret quarantine/rotation, cancellation evidence and finalization. All execution paths must remain fail-closed and tenant-bound.
15. Currency/FX: verify ISO 4217 registry precision and immutable currency snapshots; keep FX display-only and direction-sensitive, with no trade/round-trip posting. Preserve TAHAWY's separate exact unit domain and its non-currency status.

### P2 — finish the existing product surface and source parity

16. Reconcile all existing routes/screens against their server APIs, authorization, data contracts, loading/error states, Arabic/English translations, RTL/LTR layout, accessibility and responsive behavior. A screen/test/source file is not an accepted user journey.
17. Refresh the Trade-primary ↔ GitHub-target source parity register against exact current revisions. The 2026-11-17 parity audit is historical evidence and proves material divergence; it does not prove current parity. Do not copy GitHub migrations or the advanced agent runtime into Trade/Network as an assumed mirror.
18. Complete operational documentation, security/privacy/legal/accounting review, cost review, staging bindings and user acceptance for the existing implementation. Do not create another tracker; update the canonical records already identified above.

### P3 — release only after full closure

19. Public launch, production migrations, commission activation/collection, entitlement funding/promotion, reserve release, settlement, payout, wallet/FX writes and publication remain blocked until all applicable P0–P2 gates pass on the exact selected source and the owner explicitly authorizes release.

## Completion rule

No percentage or “done” label is assigned by the count of branches, files, tests or migrations. Each item is marked complete only with: (a) a reconciled source/policy contract, (b) exact implementation and migration identity, (c) relevant tests passing, (d) required D1/Worker/device evidence, and (e) no skipped or bypassed acceptance gate. New product work resumes only after this closure queue is discharged.

---

## Exact integration verification — 2026-12-04

- Last exact source/test head with completed CircleCI verification: `36f596165ea9e9eea36580da4bf344bf377ad251`. CircleCI `ci/circleci: verify` reports SUCCESS on that exact SHA. Subsequent commits in this checkpoint are documentation-only; the source/test tree is unchanged.
- CircleCI's configured verification job completed the full Bun suite, FNF/FNF React/Quanta package suites, local D1 migration smoke, interrupted-migration rollback, backup/restore, Cloudflare Worker build, server transport, currency precision runtime, HTTP/RPC security and production build.
- GitHub Actions run `47386575311` (#5430) on the corrected source/test SHA `36f596165ea9e9eea36580da4bf344bf377ad251` was cancelled by a subsequent documentation-only push before the full suite; push run #5429 (`47386563661`) remains pending. Neither is counted as a pass; CircleCI success on the exact source/test SHA is the completed hosted verification evidence.
- DroidRunner run #505 (`47386563659`) is pending on exact source/test SHA `36f596165ea9e9eea36580da4bf344bf377ad251`. Older run #498 (`47381749077`) remains in progress on SHA `78ad8bead6a72e0754af3edbf2c28060dfa001f3` and does not include the fixture corrections.
- PR #202 and #218 remain Draft/open/unmerged; PR #238 remains the Draft integration review. No production D1 mutation, commission activation, funded posting, reserve release, settlement, payout, deployment or public launch is authorized.

## Association database-boundary hardening — 2026-12-04

Issue #209's principal exclusion is now enforced below the application planner as well:
- Added forward-only migration `0330_association_rewards_exclude_transaction_principals.sql`.
- The migration installs INSERT and identity-changing UPDATE guards on both `association_pool_rewards` and `association_reward_tahawy`. A beneficiary equal to either `orders.merchant_id` or authenticated `orders.customer_user_id` is rejected at the database boundary.
- Extended `tests/association-reward-statement-plan.test.ts` to include the buyer/customer among otherwise eligible merchant candidates and prove planner exclusion. The database-boundary fixture in `tests/association-tahawy-pool-guard.test.ts` uses a distinct authenticated customer account, because `orders.customer_user_id` must satisfy the customer-role invariant, and verifies both Association ledgers reject that exact buyer principal and the seller principal.
- This supplements the application candidate loader, statement SQL, immutable snapshots, V2 destination planner, TAHAWY planner and replay validator; it does not modify historical reward rows.
- Latest source branch head: `78ad8bead6a72e0754af3edbf2c28060dfa001f3`. GitHub Actions run `47381749221` (#5401) is in progress. No full-suite or D1 acceptance is claimed.

## Association transaction-principal policy conflict and correction — 2026-12-04

### Controlling rule

Issue #209's V4 policy invariants explicitly exclude **both buyer and seller transaction principals from referral and Association rewards**. This is more specific than the older 2026-11-24 `MERCHANT-ASSOCIATION-POOL.md` sentence that said not to infer a buyer exclusion; the dated 2026-12-04 amendment in that document now supersedes the old exception. Association remains a distinct merchant-incentive component, not a referral path or a spendable TAHAWY coin/wallet.

### Source conflict found

- `commission-destination-allocation-v2.ts` already excludes both `sellerMerchantId` and `customerId` from Association candidates.
- `commission-tahawy-allocation.ts` already filters both transaction principals from Association recipients.
- `commission-pending-tahawy-ledger-writer.ts` validates that neither principal appears in Association lines.
- `association-reward-replay-validator.ts` rejects buyer/seller recipient rows in both minor and TAHAWY domains.
- In conflict, `association-fulfillment-candidate-loader.ts` excluded only the seller; `association-reward-statement-plan.ts` excluded only the seller and persisted `buyerExcluded=false`. Its tests explicitly asserted that a qualifying buyer merchant could receive the same order's Association reward. This contradicted Issue #209 and the existing destination/TAHAWY/replay validators.

### Forward correction on the existing integration branch

- Candidate discovery now requires both distinct seller and customer identities and excludes both in SQL.
- Fulfillment passes the authenticated customer ID, or a non-account guest-order principal, into candidate discovery.
- Association minor and TAHAWY reward statements now recheck both exclusions in their write-time SQL predicates and snapshot `buyerExcluded=true`.
- The statement planner excludes both principals before calculating eligible reward count and equal TAHAWY shares.
- Candidate-loader and statement-plan tests now assert both exclusions, exact SQL bindings and guest-order handling.
- These are source/test changes on the existing integration branch; no new branch was created. Exact full-suite verification has not yet run on the latest Association correction commits.

### Remaining verification

The exact corrected source must pass lint/typecheck/full Bun suite, then clean/populated migration replay and the real isolated D1 membership/listing race, rollback and Association pool-conservation acceptance in Issue #14. The existing source-level/SQLite tests do not prove the D1 concurrency boundary. Do not merge, release reserves, fund rewards, settle or pay Association beneficiaries until those gates pass.

## Full-suite failure diagnosis and fixture correction — 2026-12-04

The first integration-branch verification run `47377789214` completed 2,107 tests successfully and failed one existing agent-runtime test: `persistent agent task runtime migration 0186 > defers owner-gated task approval to the immutable effect boundary`.

The failure was not in migration 0329 or the snapshotless cancellation test. The test fixture inserted an owner approval expiring at `now + 30` while its prepared effect expired at approximately `now + 60`. The current guard chain intentionally requires exact expiry equality:
- Migration 0327 rejects an approval that outlives its exact effect.
- Migration 0328 rejects an approval that expires before the effect's full lifetime.
- Therefore a valid approval must use the exact immutable `agent_effect_intents.expires_at_epoch_seconds` value.

Updated `tests/agent-persistent-task-runtime-schema.test.ts` to read the exact prepared-effect expiry and use it for the valid owner approval fixture. The negative overlong-expiry case remains. The corrective commit is `d0d99a80c657875fe51875458e8351ce3efcafba`.

New exact-head GitHub Actions runs are in progress: push run `47379117881` (#5366) and pull-request run `47379129049` (#5367). Both have completed UI contract, adaptation contract, lint and typecheck; full-suite execution is still running. The first failed run remains recorded as failure; no success is inferred from the new pending runs.

# SWENETR — Architecture Governance and Dependency-Ordered Priority

## Exact-head full-suite failure diagnosis and fixture corrections — 2026-12-04

GitHub Actions run `47382295759` (run #5407) on integration source head `121a645778a6e84431e63f79597af8f5696336f4` completed lint and typecheck successfully, then ran 2,109 tests: 2,107 passed and 2 failed. The D1 migration, rollback, backup/restore, Worker, transport, currency, security and production-build steps were skipped after the suite failure; none is accepted.

1. `agent-persistent-task-runtime-schema.test.ts`: the unknown-outcome fixture used a wall-clock timestamp captured before the persisted lease acquisition timestamp. The schema correctly rejected a release earlier than acquisition. The fixture now reads the exact persisted `acquired_at_epoch_seconds` and uses a non-earlier timestamp consistently for quarantine, lease release and evidence persistence. Commit: `56ce9a4e8ba1ee4b2b70fd55adb3c5ba51f91d3a`.
2. `association-tahawy-pool-guard.test.ts`: the fixture attempted to use a merchant-role account as `orders.customer_user_id`, correctly violating the authenticated-customer invariant before reaching migration 0330's trigger. The fixture now uses the real customer principal ID for the buyer rejection assertion and keeps the merchant account distinct. Commit: `4ed52039da737746df335ca43eeaf7d23f85db72`.

The source/test correction commits are included in source/test SHA `36f596165ea9e9eea36580da4bf344bf377ad251`, which passed CircleCI. GitHub Actions run #5430 was cancelled before the full suite; push run #5429 and DroidRunner #505 are pending on that exact source/test SHA. No production guard was weakened. The source PRs #202 and #218 remain Draft/open/unmerged.

## End-to-end exact payer snapshot trace — 2026-12-04

The cross-flow review confirms the exact V3 TAHAWY payer snapshot is carried separately from the integer-minor compatibility projection:

1. **Order placement and gate activation:** `order.functions.ts` creates the exact payer snapshot only when the protected gate is ON. The gate-OFF order stores zero as a storage sentinel, keeps V1 registration/referral provenance, and leaves commission/payer/TAHAWY fields NULL. Activation updates the same accepted order only, after exact commercial/currency and NULL snapshot checks.
2. **Payer calculation:** `commission-payer-tahawy.ts` computes equal 1.25% shares directly in TAHAWY and validates exact conservation. The API's exact-rule response returns TAHAWY amounts and suppresses minor-unit payer amounts. The separate integer-minor projection must not be used as the V3 payer debit/entitlement source.
3. **Customer and merchant projections:** `customer-orders.functions.ts` and `merchant-dashboard.functions.ts` reconstruct remaining exact payer shares after partial cancellation and calculate buyer payable / seller net in TAHAWY. The account and dashboard UI select the exact TAHAWY representation for the V3 rule; historical/non-V3 rows retain their historical minor-unit display path.
4. **Partial cancellation:** the API validates the original TAHAWY snapshot JSON/hash, recomputes the remaining and cancelled quantities from the immutable original, and records cumulative plus incremental equal buyer/seller TAHAWY deltas. It does not rewrite the original order snapshot. The fulfillment handler independently reconstructs the ordered adjustment chain and rejects missing/mismatched TAHAWY evidence.
5. **Fulfillment:** the handler requires an activated commission snapshot, anchors the completed order to the pending vault, checks original/effective payer snapshots and hashes, and preserves exact V4 destination/referral evidence. This is a held pending projection, not proof of released funds or settlement.

### Known display boundary

The ordinary integer-minor commission projection can allocate an indivisible minor-unit remainder to the buyer for deterministic compatibility. For `commission-payer-v3-equal-125bp-tahawy`, customer and merchant read models intentionally use the exact equal TAHAWY amounts and exact TAHAWY payables/net instead. Keep the minor-unit compatibility projection out of new payer debit, entitlement, allocation, cancellation-delta and settlement decisions. Historical v4 buyer-paid snapshots remain immutable and continue through their own compatibility validation.

### Verification status

Source and test-contract inspection only. The existing partial-cancellation test asserts equal exact TAHAWY deltas and snapshot-hash validation; the focused migration regression is now included in the current integration-branch full-suite workflow, which is still running at the recorded test SHA. No completed test/CI result is claimed yet.

## Migration-lineage reconciliation — 2026-12-04

The migration comparison was performed against the actual filenames in PR #202 and PR #218, not inferred from numeric prefixes.

### Shared migration definitions

- `0133_versioned_commission_rate_rebuild.sql` has the same content SHA on both branches. The different PR patch display is base/diff context; the committed file itself is byte-identical.
- `0161_registration_tree_weighting_version_snapshots.sql`, `0191_agent_effect_intent_gateway.sql`, `0194_agent_effect_approval_pending_insert.sql`, and `0195_agent_approval_decision_transition.sql` have identical patch content on both branches.
- `0325_split_agent_effect_intent_insert_guards.sql`, `0326_split_agent_approval_owner_authority_guards.sql`, `0327_agent_approval_single_correlated_owner_proof.sql`, and `0328_agent_approval_bound_to_exact_effect_id.sql` have identical patch content on both branches. Keep the forward chain in this order: D1-depth decomposition, single-correlated authority proof, then exact immutable effect identity. Do not revert to the intermediate 0326 proof after 0327/0328.
- `0303_default_closed_v5_commission_snapshot_gate.sql`, `0305_existing_order_commission_snapshot_activation.sql`, `0307_snapshotless_order_partial_cancellation.sql`, and `0316_closed_commission_gate_uses_zero_basis_sentinel.sql` are byte-identical on both branches.
- The 0279 pending-vault migration differs only in two comment wording lines; no SQL statement differs in the inspected file content.

### Transitional differences resolved by later common migrations

- `0302_commission_snapshot_launch_gate_default_closed.sql` differs between branches: #202's intermediate version expects NULL commission basis/provenance while #218's version uses zero sentinel plus V1 provenance. Both histories subsequently apply the identical `0316_closed_commission_gate_uses_zero_basis_sentinel.sql`, which drops/replaces the earlier order-insert guard and establishes the current zero-sentinel/V1 state. Do not resolve this by choosing either 0302 file; 0316 is the common forward state.
- `0307_snapshotless_order_partial_cancellation.sql` is likewise superseded by the later trigger replacement in 0316. The integration path then adds 0329 to tighten the exact accepted snapshotless state, preserving only (a) all-NULL historical state or (b) zero sentinel plus exact V1 provenance.
- #202 contributes `0308_referral_v4_pending_tahawy_plans.sql`. Its `evidence_rule_version='referral-channel-v3-sole-available-mechanism-transfer'` records the version of the V3-shaped evidence snapshot consumed by the V4 planner; it is not the V4 allocation policy. The shared `referral-v4-settlement-plan.ts` declares `poolTransfers: []`, and verified-absent horizontal/vertical components route only to their own Budget Surplus line. Keep the V3 evidence-schema version distinct from V4 settlement-policy version; never re-enable V3 transfer behavior for new allocations.
- #218 contributes the subsequent canonical-journal, pending-vault, Association, referral-evidence, and guard-rebinding migrations 0309–0324. These are forward dependencies, not duplicate replacements for 0308. In particular, 0311 preserves Association rewards outside TAHAWY aggregation; 0312 binds allocation destination policy to the order snapshot; 0313/0314 tighten horizontal/vertical evidence; 0315 upgrades held-component settlement scope; 0320 adds exact payer journal source guards; 0321–0323 restore guards after rebuilds; and 0324 adds reviewer revocation-event checks.
- `0310_existing_order_commission_snapshot_activation_guards.sql` is a #218-only follow-up to 0305; it preserves the one-way activation exception while restoring existing commercial/payer snapshot immutability guards. Keep it in the combined migration lineage.
- `0317_order_customer_identity_immutable_after_rebuild.sql` and `0318_allow_exact_approved_effect_transition.sql` are #218-only forward repairs for identity immutability and the exact approved effect transition. Retain both in the integrated history.

### Migration acceptance remains pending

The existence and lexical order of these files do not prove clean D1 application. The integration branch's 0329 correction has not yet completed its full CI run. Required gates remain clean and populated migration replay, rollback, backup/restore, Worker/D1 semantics, and the isolated D1 fulfillment/cancellation/Association races from Issue #14.

## Migration guard defect and forward-only repair — 2026-12-04

### Confirmed defect

Migration `0316_closed_commission_gate_uses_zero_basis_sentinel.sql` redefines the partial-cancellation insert guard. Its legacy snapshotless alternative used:

```sql
commission_basis_minor IS NOT 0
AND referral_tree_rule_version IS NOT 'registration-tree-v1-child-double-parent'
AND referral_distribution_policy_version IS NOT 'referral-distribution-v1-customer-tree-channel-fallback'
```

This admits an arbitrary malformed non-NULL tuple (for example `99 / unrecognized-tree / unrecognized-distribution`) because all three negative comparisons are true. It is not equivalent to the only supported historical state, which is all three fields NULL. The defect is in the identical migration on both #202 and #218.

### Forward-only correction committed on the existing integration branch

- Added `migrations/0329_exact_snapshotless_partial_cancellation_state.sql`, which replaces only `trg_order_quantity_adjustment_insert_guard`.
- The legacy alternative now requires all three fields to be NULL.
- The current alternative requires exactly zero basis plus the V1 registration-tree and referral-distribution provenance values.
- All remaining actor, order-state, inventory, quantity, currency, adjustment-delta, pending-vault and allocation guards are copied unchanged from 0316.
- Added `tests/partial-cancellation-zero-sentinel-guard.test.ts`. It extracts the exact state clause from migration 0329 and executes it in Bun SQLite against six positive/negative state tuples, including the malformed all-non-NULL tuple that 0316 incorrectly admitted.
- Commits: migration `8c5feeebb79bd5a6e17bce0fa42bf167d1626a27`; focused regression test `d6d1cb332e2f897f9278e4a5a363b084bad18978`.
- The exact branch graph confirms this is the existing integration branch descended from both #202 and #218; no new branch was created.

### Verification status and remaining gate

The predicate truth table was independently checked with SQLite during source review: current sentinel accepted, all-NULL legacy accepted, arbitrary all-non-NULL rejected, and mixed/missing provenance rejected. The committed Bun test has **not yet been run** in this session. No CI, full migration replay, D1 test, or Termux run is claimed. Before integration, run the focused test, full Bun suite, clean/populated ordered migration replay, rollback and backup/restore; then real isolated D1 handler/race tests required by Issue #14. Both source PRs remain Draft/open, and no merge/deployment/financial activation is authorized.

## Clause-level source audit — 2026-12-04

This audit narrows the three policy-document differences using the exact #202 and #218 source snapshots. The inspected order API, unified commission engine, launch-gate helper, Association candidate loader, Association statement planner, and Association candidate tests have identical blob SHAs on both branches; they are shared source, not branch-specific alternatives.

### Clause 2 — exact payer arithmetic versus minor-unit projection

- `src/lib/commerce/commission-payer-tahawy.ts` defines `commission-payer-v3-equal-125bp-tahawy`: one minor unit = 100,000,000 TAHAWY; buyer = gross minor × 1,250,000 TAHAWY; seller = the same; total = 2,500,000 TAHAWY per gross minor; exact remainder is zero for this canonical rate. This is the authoritative exact payer arithmetic for the V3 snapshot path.
- `src/lib/commerce/commission-engine.ts` independently checks the total and equal payer conservation against gross before returning the unified snapshot.
- `src/lib/commerce/buyer-paid-commission-pricing.ts` still computes a whole-minor-unit display/projection by assigning an indivisible fee minor-unit remainder to the buyer. This is not equal to the exact TAHAWY split. The API's V3 exact-TAHAWY response deliberately returns the minor-unit buyer/seller fields as null and supplies TAHAWY amounts instead. Do not use the integer-minor projection as a new payer debit, entitlement or settlement basis.
- Therefore Section 2 must preserve the #218 exact formula and explicitly preserve the projection boundary. The #202 wording alone is too vague to constrain the known integer-minor projection. This does not authorize a change to historical V4 buyer-paid snapshots.

### Clause 2A — gate OFF snapshot shape

- Issue #79 is the controlling owner-approved decision: gate is a launch-timing guard only; default OFF; no buyer-facing commission preview and no commission snapshot; server/API enforcement; missing/invalid/unavailable values fail closed; order creation and unrelated order behavior remain unchanged; enabled state retains existing 250bp behavior. No production activation or collection is authorized.
- `src/lib/commerce/commission-launch-gate.ts` opens only for exact string `true`.
- The shared `src/lib/api/order.functions.ts` validates the snapshotless OFF state as `commission_snapshot_required=0`, `commission_basis_minor=0` storage sentinel, V1 registration-tree and referral-distribution provenance identifiers retained, and all commission destination/policy/rate/payer/split/amount and TAHAWY payer snapshot fields NULL.
- Thus the #202 clause's retained V1 provenance fields plus zero storage sentinel match the current shared source. The #218 shortened wording omits the two required provenance identifiers. Keep the zero sentinel explicitly described as storage-only, never gross/basis/fee/entitlement. The snapshotless fulfillment guard remains intact; do not weaken it to bypass the gate.

### Clause 7 — Association eligibility and actor boundary (historical audit superseded 2026-12-04)

- The initial #218 source audit correctly recorded the then-current seller-only behavior, but its buyer-eligibility conclusion was superseded by Issue #209 on 2026-12-04. It is retained here as historical evidence, not as the active rule.
- **Current rule:** both transaction principals — the executing seller and the authenticated buyer — are excluded from Association rewards for that same order, even if the buyer independently has merchant eligibility on other transactions. Association eligibility is evaluated only after excluding both principals.
- The forward correction aligns candidate discovery, write-time SQL, immutable eligibility snapshots, V2 destination planning, TAHAWY planning and replay validation. Migration `0330_association_rewards_exclude_transaction_principals.sql` adds database-boundary INSERT and identity-changing UPDATE guards to both Association reward ledgers.
- Association remains a distinct merchant-incentive component, not a referral path and not a spendable TAHAWY wallet. Its independent exact-product, active-membership, in-stock listing and three-prior-fulfilled-sales requirements remain in force for other eligible merchants.
- Issue #14 remains the required real isolated D1 acceptance gate for concurrency, membership/listing races, atomic batch rollback and Association-pool conservation. SQLite candidate tests are not proof of D1 race correctness.

### Resulting policy-document reconciliation

For the next canonical-baseline revision, use:
- Section 2: #218 exact TAHAWY formula and projection boundary, with the original prohibition on rounding either payer's exact share.
- Section 2A: #202's full OFF-state shape, while explicitly identifying the zero basis as a storage sentinel only.
- Section 7: #218's eligibility predicates and write-time recheck, with clear explanation that only the seller is excluded and a buyer may qualify independently as a merchant in the distinct Association pool.

Do not edit either PR's canonical baseline yet: the branch histories still diverge, and this reconciliation belongs in the architecture review first. The next source audit should trace every read/write of `buyer_commission_minor`, `seller_commission_minor`, `buyer_commission_tahawy`, and `commission_snapshot_required` through order creation, fulfillment, cancellation, customer/merchant read models and ledger writers, then test the same semantics. The source-level evidence above is not runtime acceptance.

# SWENETR — Architecture Governance and Dependency-Ordered Priority

## Current #202 / #218 architecture reconciliation — 2026-12-04

This checkpoint supersedes prior branch-head, divergence-count and current-status claims below wherever they conflict. It records source inspection and dependency analysis only; it does not select a merge winner or authorize branch-history rewriting.

### Exact branch graph

- PR #202: `fix/termux-issue-200-full-suite-20261127` at `2c8f53acf67a5247a3f912f1ea1801eb987ffe22`; base `fix/shared-commission-payer-split-20261124` at `2ed47cd67b572d5ebcc9f969b042ce08f177862d`; compare is 172 ahead / 0 behind.
- PR #218: `feat/issue-217-v4-pending-promotion-20261128` at `8a411356eb71a219decc8503e07ea137c6462369`; recorded base remains the earlier #202 commit `7606aa1f0b4493aeb7607d11a7d4f4bb55ca53b7`.
- Current #202-to-#218 tip comparison is diverged: 655 commits ahead / 129 behind, common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`, 139 changed paths between tips. Since the common ancestor, 74 paths were modified on both branches. This is a measured dependency conflict, not a merge recommendation.
- Exact-head CircleCI `ci/circleci: verify` is FAILURE on both current heads. #202 job: https://app.circleci.com/workflow/bf2906f7-088b-48d2-942c-922a8f25e032/job/bc3c1dcb-3c42-4f8a-9a7a-ed58cc0a3a13. #218 job: https://app.circleci.com/workflow/0b2ec88b-666f-4205-b679-65aedfe92e54/job/812eb703-0cc0-401c-a3c1-9ab0f8f8d65d. Failure causes are not established from available status evidence; neither result is a pass.
- Both PRs remain Draft/open/unmerged. Do not merge, rebase, retarget, force-update or cherry-pick while shared paths and dependencies remain unclassified. No new branch is required or authorized for this reconciliation.

### Architecture and policy-document conflict inventory

- The canonical policy baseline has identical text in Sections 1, 3–6, 8–12 and 15 across #202 and #218. Sections 2 (payer calculation details), 2A (default-closed gate/storage semantics) and 7 (Association eligibility) differ and require clause-level reconciliation against the owner-approved decisions and current source/schema guards. Do not replace either complete baseline with the other.
- Sections 13–14 are not equivalent snapshots: #202 still carries the earlier PR #169 source-routing/status view plus dated Sections 16–18; #218 carries a newer integration routing/status view. The #218 version is also stale relative to the measured 2026-12-04 heads and still describes the 0326 six-guard intermediate repair as the current D1 guard, while its branch now contains 0327/0328 exact-effect hardening. Refresh only after reviewing the exact current source and preserving historical status as dated evidence.
- The architecture priority document, Knowledge Base Index and Execution Register have distinct content on both branches. Their divergent status snapshots must be reconciled by provenance and exact SHA; do not copy an entire document or treat the latest edit timestamp as policy authority.
- The #218 policy-to-architecture traceability document is useful as a bounded-context/source map, but it is a source-review artifact, not proof of runtime, hosted D1, Worker, Termux, funded settlement or release acceptance.

### Confirmed migration overlap and duplicate-work avoidance

- The 74 shared-path set includes migrations 0133, 0161, 0191, 0194, 0195, 0279, 0316 and 0325–0328, along with order/commission APIs, commission engine, tests, CI workflows and the core governance documents. Resolve migration lineage and trigger ownership before integrating source/test changes.
- `migrations/0195_agent_approval_decision_transition.sql` has the same blob SHA `32ce32ac6ea16c0722e3f2731440ee97151d98d2` on #218 and PR #233. The row-value, single-correlated owner-approval proof is already present on #218; do not cherry-pick or duplicate this identical correction.
- #218 also contains migrations 0327 and 0328, which restore a single correlated proof and bind approvals/transitions to exact effect IDs. Review these as the forward successor chain; do not resurrect the intermediate 0326 split-guard design as the final authority.
- PR #233 remains a separate historical follow-up candidate. Its matching 0195 blob is not a reason to integrate the entire PR or to alter the #218 branch graph.

### Required reconciliation sequence

1. Freeze the two exact heads above as review inputs; keep all historical failure evidence attached to its original SHA.
2. Reconcile the differing policy clauses 2, 2A and 7 without changing owner-approved semantics: 250bp total, 125bp per payer, gate OFF with no commission/payer/TAHAWY snapshots, and Association's exact-product/eligibility requirements.
3. Reconcile architecture routing and source-of-truth documents against current source, migrations and tests. Mark stale status text as historical; do not delete it.
4. Review migration 0133 and the 0191/0194/0195/0325–0328 trigger lineage, then shared commerce source and tests. Preserve one commission engine, independent vertical/horizontal pools, exact TAHAWY precision and immutable historical snapshots.
5. Only after source conflicts are classified, define the minimal forward-only integration sequence. Then run focused tests and full exact-head verification; never treat skipped checks or failed CI as success.

### Safety boundary

Read-only architecture reconciliation only. No production/shared D1 migration, financial journal write, commission collection, entitlement funding/promotion, reserve release, settlement, payout, wallet transfer, FX, deployment, publication or public launch is performed or authorized.

---


**Status:** Owner-directed working rule, recorded 2026-10-27.  
**Applies to:** Every future owner request, change, feature, migration, test, UI change, and integration.  
**Authority:** This document governs *ordering and intake only*. It does not silently approve new business rules, erase history, authorize deployment, or activate financial operations. The Master Project Plan preserves the full approved vision; the Execution Register remains the task/evidence ledger; ERROR-TRIAGE remains the single active defect index.

## Exact verification correction — 2026-11-25

This correction supersedes earlier exact-head status statements below wherever they conflict:

- **PR #97:** current head is `41e9bbf724538f7891b7072d016fdf7145cf004c`; CircleCI `ci/circleci: verify` is **failure** (2026-11-24 23:22:16 UTC): https://app.circleci.com/workflow/4ebc723d-591a-4f9e-a370-369c9e50d02e/job/d275db5a-88dd-4d57-95a7-0e4d0ba27efa. The earlier `8951db4...` success is historical and does not describe the current PR head. PR #97 remains Draft/open/unmerged.
- **PR #169:** current head is `f23b16f2ddebda9637dd1b4711745be6f2646550`; CircleCI `ci/circleci: verify` is **failure**: https://app.circleci.com/workflow/9de9e9d4-4023-4269-a966-19eab9055a3e/job/e439b67a-0032-4f73-b85a-48878bf21f1f. The preceding source/test checkpoint `5a734a2...` passed at 22:47:49 UTC. The later migration-0281 trigger qualification and fulfillment response-text changes remain candidate change points, not a proven root cause. The latest failure also occurs after documentation-only commits; CircleCI logs are inaccessible, so cause remains **unknown**.
- PR #169 still targets `fix/termux-verification-defects-20261122` at recorded base SHA `79c5168cac9bed3dfa03638ac63dfcf6fd9ba8f9`. PR #97 head `41e9bbf...` is three commits beyond that common ancestor (`8951db4`, `ae6e462`, `41e9bbf`); comparing PR #97 head with PR #169 head reports `diverged`, 319 commits ahead and 3 behind. No rebase, merge, or retarget has been performed.
- Issue #170 has zero runner comments/results. No Termux execution is claimed.
- No production migration, D1 write, collection, payout, reserve release, deployment, or public launch is authorized or claimed.

## Current execution reset — 2026-11-24

This is the controlling execution order. It supersedes older undated or conflicting "next task" lists for sequencing only; it does not erase accepted requirements or authorize merge/deployment/financial activation.

## Owner-approved commission destination policy — 2026-11-24

The complete destination split is now settled for new policy versions: 50% SWENETR project, 10% Association, 20% horizontal merchant-only transaction referral (excluding the executing merchant), and 20% vertical referral split 10% per transaction side. If one side has no eligible vertical tree, its 10% moves to the other side's eligible tree; if neither side has an eligible tree, the entire vertical pool moves immediately to Budget Surplus. Within each actual eligible tree, use the previously approved root-to-leaf weights 1:2:4:8..., excluding the executor. Any amount with authoritatively verified absence of an eligible beneficiary, plus indivisible minor-unit remainders, goes immediately to the separate Budget Surplus ledger. Unverified or incomplete evidence is held for review and must never be mislabeled as surplus. Historical allocation snapshots remain immutable. The payer split is independent. This policy decision is approved; its implementation and verification remain open.


**Repository facts (2026-11-25 structural snapshot):** 1,602 tree paths; 270 SQL migrations; 262 unique numeric migration prefixes; 204 test files; 133 docs; 89 branches; 65 open PRs, all Draft. Current API comparison finds 39 open PRs whose recorded base SHA differs from the current base-branch head, and 24 branches without an open PR head. These counts are inventory signals, not merge/delete instructions. These are structural counts only. Latest inventory details are in REPOSITORY-INVENTORY-AND-RECONCILIATION.md. Counts are not progress percentages.

**Exact verification state at this update:** PR #97 head `8951db49910835b8019332d9eef61dd87b6e25e1` reports CircleCI `ci/circleci: verify = success`; PR #97 remains Draft/open/unmerged. Issue #170 has no runner comments/result, so no Termux run is claimed. PR #169 intermediate source head `5a734a261feaf0e5df43fc88ee073c1cbf8c4927` passed CircleCI verify; latest head `4d90af42fa3c9afd199c9a641922226d36d54a7b` reports FAILURE. CircleCI job page requires login and public API endpoints return 404; failure cause is not established. PR #97 exact head `8951db49910835b8019332d9eef61dd87b6e25e1` remains verify SUCCESS. Issue #170 has zero runner comments. PR #169 base remains `79c5168cac9bed3dfa03638ac63dfcf6fd9ba8f9`, older than PR #97 current head; no rebase/retarget has been performed. Raw CircleCI logs are inaccessible; cause is unknown. PR #97 exact head `8951db4...` reports verify success. PR #169 remains Draft/open/unmerged and GitHub reports mergeable, but its recorded base is one commit behind PR #97 current head. No rebase/retarget, Termux run or hosted D1 application is claimed.

### Ordered work — do not parallelize unrelated features

1. **P0 — Restore a reliable integration graph.** Keep PR #169 → #97 → fix/commission-reserve-terminal-states as the active chain. Reconcile all 65 Draft PRs and 88 branches by exact base/head SHA and diff. Treat the 34 stale-base records as graph-reconciliation work, not automatic closure. Preserve all source branches until each is classified. Do not use main as the integration baseline; its source/migration tree is incomplete.
2. **P0 — Resolve the underlying exact-head CI failure on PR #97.** Obtain the failing CircleCI step/log, reproduce the first deterministic failure in a supported runtime, fix one root cause at a time, and rerun on the new exact SHA. Do not infer the failure cause from the status badge or claim local tests that were not run.
3. **P0 — Prove migration lineage and recovery.** Reconcile all 269 migration files, seven duplicate-prefix groups and observed gaps; prove clean local D1 replay, second-apply no-op, populated-upgrade preservation, foreign-key integrity and interrupted-migration recovery. No production D1 writes.
4. **P0 — Accept the implemented order/commission gate lifecycle.** Source now preserves v5 snapshots regardless of gate state. Migrations 0280–0281 add immutable destination-policy versioning, normalized pending destination lines, a pending Budget Surplus entitlement subledger, and a completeness commit required before the vault-held event. Gate-closed fulfillment constructs a conserved V2 minor-unit plan from ancestry, horizontal eligibility and Association evidence, hashes it, and persists the plan and normalized lines atomically. Pending surplus rows are unfunded entitlements, not collected cash. Pre-0280 orders remain not_snapshotted. PR #169 exact-head CircleCI now reports success on `5dbf688...`; PR #97 exact head `8951db4...` also reports verify success. Termux issue #170 remains open with zero runner comments; no Termux execution is claimed. Remaining: diagnose CI, prove migration replay/populated upgrade, complete V4 settlement/promotion into funded destination ledgers, implement funded cash Budget Surplus posting with idempotent reconciliation, and pass authenticated Worker/D1 acceptance. No fee collection, payout, reserve release or settlement activation.
5. **P0 — Implement the now-approved 100% destination-allocation policy.** The owner decision is settled at 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical, with 10% per side, full reallocation to the sole eligible side when the other side has no tree, and immediate Budget Surplus routing for every unclaimable amount. New order and pending-vault destination snapshots are implemented in migration 0280; a pure V2 minor-unit all-destination planner and migration 0280 snapshot/guard are committed. The separate V4 referral planner and tests cover independent vertical/horizontal minor-unit and TAHAWY pools, but do not yet persist the complete 50/10/20/20 destination envelope or post Budget Surplus entries. Remaining: connect V4 referral planning with Association/project destination planning, persist the complete evidence/settlement envelope, add atomic/idempotent Budget Surplus posting, exactly-once promotion, and replay/concurrency/populated-D1 tests. A forward-only successor schema is not yet committed. Preserve historical V3 facts. Preserve historical V3 settlement facts and 50/20/20/10 allocation snapshots unchanged. Keep promotion disabled until exact-head CI and Worker/D1 replay prove the complete destination set.
6. **P0 — Close identity/security and commerce transaction acceptance.** Verify registration/session/role/tenant boundaries, stock reservation, order placement, cancellation, fulfillment, idempotency, rollback and concurrency through local Worker + disposable D1. Source assertions and SQLite-only tests are not Worker/D1 acceptance.
7. **P1 — Reconcile referral/Association/TAHAWY implementation stack.** Continue the successor settlement chain #60 → #64 → #65 → #66 → #68 → #69 → #70 → #72 as one dependency stack. Compare #67 as an earlier writer candidate; do not integrate both. Keep #71 as historical evidence until #72 is accepted, as its PR description directs. Preserve the approved root-to-leaf 1:2:4:8 weighting and historical V2 snapshots.
8. **P1 — Close stockout route lifecycle and evidence.** Prove route cap/episode semantics, canonical product match, route participant attribution, executor exclusion, fulfilled-order binding and notification evidence.
9. **P2 — Product journeys and UI.** Only after the owning domain/API/schema contracts are accepted; require role authorization, error/loading states and interaction tests for every operational screen.
10. **P3 — Release gates.** Legal/privacy/accounting, security/accessibility, full E2E, cost review, design/build completion and explicit owner authorization. No public exposure before all gates.

**Cleanup policy:** update existing canonical records; do not create another parallel inventory. Close/delete a PR or branch only when its implementation is proven merged, replaced or intentionally abandoned and its unique evidence has been preserved. A PR explicitly labeled superseded may still have an owner-stated retention condition; honor that condition. Never mass-close or mass-delete based on age, Draft status or stale base SHA alone.

## 1. Operating rule: document first, implement second

Every new request is first recorded as a requirement/change proposal with:
1. Exact owner wording or a faithful summary, date, and approval status.
2. Affected architecture layers, data contracts, financial/security invariants, and existing decisions.
3. Dependencies, conflicts, migration impact, and whether it changes historical data or behavior.
4. Priority and reason, acceptance criteria, required automated tests, and evidence needed to call it complete.
5. Status: `PROPOSED`, `OWNER-APPROVED`, `IN PROGRESS`, `BLOCKED`, `CODED`, `TESTED`, or `ACCEPTED`.

An idea is not approved merely because it was discussed. A new approved request is added to the roadmap and ranked; it does not automatically interrupt the active P0 task. No accepted requirement is deleted: when a later decision supersedes one, mark the older decision **SUPERSEDED** and link the replacement. Do not change code to satisfy two conflicting rules at once.

Before implementation, write a small change-impact note: source-of-truth files, server/API contracts, schema/migration, data/financial effects, security implications, regression tests, rollback/compensation approach, and documentation to update. Prefer one coherent vertical slice over parallel unrelated feature work.

## 2. Architecture boundaries

- **Repository readiness:** `README.md` says the full application source migration is incomplete and the repository must not be treated as deployable. The current Master Plan now labels the earlier deployed-MVP statements as historical and repeats the current blocked/not-accepted release gate. The documentary contradiction is therefore reconciled; actual source/configuration/platform-binding completeness and release readiness remain unverified. Do not deploy or infer deployability from historical deployment records.
- **Product/source of truth:** one shared merchant/product/order/inventory model; do not create duplicate module-specific sources of truth.
- **Server trust boundary:** server-derived identity, tenant/owner scope, amounts, eligibility, and trusted configuration; client state or route visibility is never authorization.
- **Transaction integrity:** atomic writes, idempotency, concurrency-safe state transitions, immutable snapshots, append-only audit evidence, and explicit compensating entries for reversals.
- **Financial separation:** keep project commission, registration-referral tree, transaction-referral/reroute, Association, TAHAWY aggregation, ordinary live-currency wallets, and Budget Surplus distinct. Shared orchestration does not mean shared balances.
- **Policy immutability:** the 2.50% gross-sale commission and 1.25% buyer / 1.25% seller payer split are current. New destination allocation is owner-approved at 50% project / 10% Association / 20% horizontal merchant-only / 20% vertical (10% per transaction side). The vertical pool reallocates only between the two vertical trees; the horizontal pool is independent. Any amount without an eligible beneficiary goes immediately to Budget Surplus. Existing V3 cross-mechanism transfer behavior is historical and must not be used for new policy snapshots. The V2 minor-unit all-destination planner, immutable order/vault snapshots, and gate-closed fulfillment evidence binding are committed on PR #169. The separate V4 referral planner and tests cover vertical/horizontal minor-unit and TAHAWY pools only. The complete V4 destination settlement ledger/writer and Budget Surplus persistence are not yet implemented; surplus lines currently exist in the held plan snapshot only. Keep `policy_review` and promotion disabled until those integrations and tests pass.
- **TAHAWY/SWENETR:** 100,000,000 eligible TAHAWY represents one planned SWENETR unit, not a fiat exchange rate. No buying/selling SWENETR. Ordinary-holder conversion/threshold paths remain gated by the latest owner decision plus legal, accounting, security, FX, reconciliation, and explicit activation gates. The owner's separate exception applies only to the project's own 50% share and does not by itself change any financial calculation or move money.
- **No false completion:** code exists, unit tests pass, local Worker/D1 integration passes, CI passes, and production acceptance are different statuses. Cite exact commit and observed check. Never infer the reason for a failed CI run without logs.

## 3. Ordered implementation queue

### P0 — Re-establish one reliable source of truth and protect the foundation
1. Keep governance/source instructions scoped and evidence-based. Root `AGENTS.md` now carries an explicit notice that its inherited scroll-scrub/Higgsfield template text is legacy scaffold material, not SWENETR architecture authority; retain the underlying historical text and assess files individually. The README/Master-Plan readiness wording is now aligned: earlier deployment statements are historical, while current source/configuration/platform-binding completeness remains unverified and release readiness blocked.
2. Keep Master Plan, Execution Register, Error Triage, commission policy, wallet policy, owner-control contract, and test plan consistent. Preserve history; label superseded decisions instead of erasing them.
3. Verify current branch head and status for the exact commit before planning around CI. Diagnose one reproducible failure at a time; do not add unrelated features while a P0 regression is unresolved.
4. Review migration order and dependencies, immutable order/commission snapshots, schema constraints, clean local migration chain, and local-only test isolation. No production migration or data mutation.
5. Harden and prove server-side authentication, owner/tenant authorization, CSRF/origin/session rules, rate limits, direct RPC transport, idempotency, and fail-closed behavior.
6. Complete real local Worker + disposable D1 integration for order creation, final-stock concurrency, cancellation/fulfillment races, commission accrual, rollback, and ledger invariants.

### P1 — Close financial correctness and accounting invariants
1. Prove gross-sale basis, merchant-listed price, integer minor-unit arithmetic, currency precision, the current 2.5% total commission and 1.25%/1.25% payer split including remainders and large values. Keep destination-allocation conservation blocked until the owner-approved 100% schedule is reconciled.
2. Prove eligibility and isolation for each component; verified referral ancestry and transaction reroute are separate evidence paths. Test reversal/compensation and no double consumption.
3. Prove Association exact-product identity, three confirmed completed-sale threshold, seller exclusion, deduplication, eligibility races, and reserve conservation.
4. Prove TAHAWY aggregation source ownership, source/terminal-state guards, idempotent retry, concurrent claims, reversal compensation, immutable records, and unchanged wallets/Budget Surplus.
5. Keep the owner project-share exception as audited policy metadata only until a separately designed, reviewed, and tested financial path exists. No payout or money movement is enabled by the setting.

### P2 — Finish dependable core commerce and operational acceptance
1. Authenticated merchant/customer journeys, product lifecycle, inventory, orders, pricing, stock restoration, and privacy/tenant isolation.
2. Product canonical identity and verified matching, durable outbox/notifications, stockout routing limits, customer consent, cancellation/return/dispute handling.
3. Reconciliation, backup/restore drills, privacy/terms, support and legal/accounting review before any pilot or financial activation.

### P3 — Build approved user-facing capability on stable contracts
1. Owner control-center modules, merchant dashboards, Store OS/POS, barcode/QR, multilingual RTL/English UI, accessibility, responsive black/gold brand.
2. Expose only features with real data contracts and tested authorization. Mark unconnected modules as unavailable, not live. UI must not imply that a policy setting performs a financial operation.

### P4 — Future integrations and scale
1. Referral/agency/dropshipping, alternative suppliers, Local Brand Launchpad, external channels, payments, shipping, multi-agent orchestration, government/trade gateway, globalization.
2. Each integration requires owner-approved scope, lawful/technical permission, cost assessment, server-side contract, test doubles/isolated tests, audit, reconciliation, and failure/reversal handling.

## 4. Change-control checklist (required for every future addition)

- [ ] Capture requirement, provenance/date, and approved/proposed status.
- [ ] Check existing decisions and mark any superseded rule explicitly.
- [ ] Identify architecture layer, data owners, server contracts, schema and migration impact.
- [ ] Identify security, privacy, financial, concurrency, idempotency, reversal, and audit effects.
- [ ] Rank by dependency and risk; explain why it belongs before the next task.
- [ ] Define acceptance criteria and regression tests before coding.
- [ ] Implement the smallest coherent slice; do not bundle unrelated refactors/features.
- [ ] Update Master Plan + Execution Register + relevant domain document; update Error Triage only for active defects.
- [ ] Run the narrow regression test, then required CI suite; record exact commit and observed result.
- [ ] Keep unresolved items blocked/open; never infer production acceptance from CI.

## 5. Historical execution snapshot — 2026-11-07 (not active queue)

Historical snapshot note: the task list in this section records the state as understood on 2026-11-07. It is retained for provenance and must not be used as the current next-task list. The controlling 2026-11-24 queue is the Current execution reset above. Current source/evidence state at that earlier checkpoint:

- **Journey schema and evidence:** migration 0136 adds order-scoped journey sessions, ordered hops, append-only journey events, and nullable journey/terminal-hop/snapshot-hash links on legacy route intent/evidence. Populated pre-0136 SQLite upgrade tests preserve legacy single-edge rows and leave new journey fields NULL; no historical journeys are inferred.
- **Runtime route journey:** the order API accepts a journey session, validates the selected starting edge and resolved terminal edge, binds the journey to the order/idempotency request, and writes order-bound fulfillment evidence. The pure route attribution projection supports A→B→C and excludes the final executing merchant.
- **Held referral materialization:** an owner-only writer creates deterministic settlement/reclassification/held-destination facts in one D1 batch, verifies exact read-back, and supports replay/competing-request checks. An owner-only read-only audit verifies the committed materialization. These paths do not release the reserve or pay beneficiaries.
- **Worker/D1 evidence:** the recorded disposable local Worker/D1 RPC suite covers owner authorization, injected batch rollback, competing requests, exact replay, verified vertical ancestry, one-hop and multi-hop A→B→C, plus read-only preview/audit no-write and tamper checks. Exact CI evidence is recorded in the Execution Register. This is not remote/production D1 verification.

At that historical checkpoint, the dependency-ordered work was:

1. **P0 — Finish repository and migration acceptance:** reconcile the complete active-branch migration/trigger/FK inventory and duplicate numeric prefixes; complete the branch/PR dependency graph without mass-merging or deleting; retain populated legacy-upgrade fixtures; close any remaining reproducible Worker/D1 rollback, concurrency, authorization, and route/order idempotency gaps. Keep all D1 execution isolated; no shared preview/production mutation.
2. **P0-A — CBE display-source gate:** the selected source remains the CBE Official Exchange Rates page for indicative product display only. Basic direct GET/host/HTML/series-marker checks have now passed in isolated local Workerd under CircleCI (diagnostic commit `2a8d7aa9cce8e6bb20ba78d29a9e84bacd796e46`). The remaining gate is an authentic official-page fixture, publication-date freshness, exact table/row/unit validation, deterministic parser tests, and fail-closed behavior. Do not enable a production provider, cache, schema, or customer conversion before those checks pass. FX remains excluded from all financial ledgers and settlement.
3. **P1 — Versioned registration-tree weighting:** the controlling 2026-11-18 owner clarification is root-to-leaf geometric 1:2:4:8:... over the exact verified ancestor chain. Current order placement snapshots V1; V2 (4:2:1) is retained only for historical compatibility. Do not reinterpret old orders. Preserve the operational ancestry-query budget as a safety limit, never as a policy cap; prove complete-chain verification, bigint/minor-unit apportionment, replay and reversal behavior.
4. **P1 — Referral policy/schema reconciliation:** the existing runtime settlement materializer is tied to its persisted referral-channel policy version. Any later four-subpath or revised channel rule must be explicitly owner-approved, versioned, supported by authoritative evidence loaders and a matching reserve/reclassification schema, and replay-safe. Do not wire pure arithmetic into financial writes or infer a missing customer/merchant subpath.
5. **P1 — Separate stockout compensation requirement:** design and test the three-entitlement same-product compensation rule independently. It is not implemented by the three-route attempt ceiling or Association's three-sale eligibility threshold.

Do not enable payout, release reserves, run production migrations, merge draft integration branches, or deploy without the separate owner authorization and evidence gates. Continue one dependency-ready task at a time; update the Execution Register with exact commits and observed checks, and distinguish CI/local disposable D1 evidence from production acceptance.


## Historical owner decision sequence — currency-scoped TAHAWY, isolated wallets, SWENETR backing — 2026-10-27

This dated sequence records approved requirements and its historical ordering only. It is not the current task queue; use the Current execution reset at the top of this document. It does not authorize monetary movement or activation.

### P0-A — Reconcile data contracts before changing runtime behavior
1. Inventory every TAHAWY source, recipient reward, aggregation-book entry, wallet balance, reserve/surplus entry, claim/reversal, FX snapshot, SWENETR unit balance, and UI/report consumer. Trace schema → server write → ledger → read model → UI.
2. Verify currency code and minor-unit precision are mandatory and immutable at each source entry; partition TAHAWY by source_currency + source_minor_digits. Mixed-origin TAHAWY (e.g. 500 units from USD/EUR/SAR transactions) must remain separate currency-context balances. Do not sum unlike currencies into a convertible balance.
3. Mark every assumed TAHAWY-to-SWENETR ratio/threshold as planning-only unless independently approved in a reconciled denomination contract. Existing 100,000,000 TAHAWY-per-live-currency-minor-unit rule does not define a universal SWENETR ratio.
4. Acceptance: migration-chain tests; mixed-currency/precision tests; ownership/source linkage; immutable audit history; no change to existing balances; exact current-head CI status.

### P0-B — Model and prove mutually exclusive user choices
1. Keep the ordinary live-currency wallet separate from the user's SWENETR wallet. For a direct-currency choice, credit only the original transaction currency under its currency-specific minor-unit rules. For a future SWENETR choice, consume the exact source entitlement once and credit only the separate SWENETR ledger after all gates are approved.
2. Implement source-entitlement claims as idempotent, atomic, auditable entries with explicit compensation/reversal linkage. Prevent a retry, race, or reversal from consuming/crediting both routes or counting the same entitlement twice.
3. Acceptance: 0/1/many sources, mixed currencies, concurrent choices, duplicate retries, reversal/compensation, insufficient/held/reversed entitlements, and isolated disposable Worker/D1 tests.

### P0-C — Restricted multi-currency SWENETR backing subledger; valuation remains blocked
1. Design a dedicated future-conversion/backing ledger partitioned by original currency. It is not ordinary Budget Surplus, not the project's 50% commission share, and not an Association/referral remainder. Only an approved future SWENETR-route claim can move an entitlement into this restricted ledger; use double-entry reconciliation and never double count.
2. Developer/owner reporting must retain each source currency and valuation evidence. User-facing aggregate USD value is allowed only after every input is converted through an approved, timestamped FX basis; never add nominal USD/EUR/SAR amounts directly.
3. Before any operational SWENETR valuation, specify and test the FX source and fallback, timestamp/staleness, valuation frequency, eligible backing assets, liabilities/fees/held/reversed treatment, total outstanding-unit denominator, rounding/precision, custody, reconciliation, and disclosure. Until then, no live SWENETR price, issuance, mining, redemption, cash-out, settlement, or trading.
4. Permanent current restriction: no buying/selling SWENETR with live currencies. Any future trading requires a separate legal/accounting/security review and direct owner authorization.

### P1 — Complete commission component separation and allocation proofs
1. Finish independent 20% transaction-referral and 20% registration-referral paths; never release the combined compatibility reserve into an unverified recipient path.
2. Finish Association and referral floor-remainder conservation, reversals, race handling, and arbitrary-precision pool caps.
3. Prove exact 50/20/20/10 commission conservation and all ledger boundaries before considering financial activation.

### P2 and later — Only after P0/P1 gates
Continue core commerce, user-facing owner/merchant/customer modules, integrations and scale in the already defined P2–P4 order. Do not skip ahead because a UI or isolated unit test exists.

### Historical next action at that time (not current)
**Start at P0-A, task 1:** produce the schema-to-UI inventory and identify exact gaps; then finish P0-A before altering wallet writes. After each slice: add targeted regression tests, run CI, record the exact commit and status, update this queue and the Execution Register, then advance to the next numbered task. If a test fails, stop feature progression and fix that failure first. No merge/deploy or financial activation.


## Owner-approved change — 2.5% SWENETR conversion fee (2026-10-27)

- Future approved TAHAWY-to-SWENETR conversion must apply a **2.5% fee to gross SWENETR conversion value**, borne by the user and deducted from the user's net conversion result. Record the fee as additional project income.
- Treat the fee as its own ledger/accounting component; it is not part of the sales commission split and cannot change the fixed 50/20/20/10 policy. Do not post it to Budget Surplus, the project's 50% commission entitlement, Association/referral ledgers, or the restricted backing ledger.
- Preserve source-currency partitions and valuation evidence. Never sum raw nominal values across currencies. A common-currency fee basis requires approved timestamped FX, and the fee requires explicit precision/rounding and reconciliation rules.
- Required acceptance tests: 2.5% calculation boundaries; source-currency partitioning; fee plus net-result conservation; retry idempotency; failed/cancelled conversion; reversal/compensation; no double counting; ledger isolation; and owner-only reconciliation.
- **Activation gate:** denomination and valuation remain unresolved. Document the policy now, but do not implement/activate monetary debits, fee income credits, or conversion execution until legal, accounting, FX, security, disclosure, reconciliation and explicit owner-approval gates are satisfied.


## P0 continuation update — fulfillment concurrency and replay — 2026-11-05

The current P0 commerce slice now includes exact Association TAHAWY child-ledger conservation in both the final fulfillment guard and the read-only fulfilled-order retry path. The implementation and regression tests passed CircleCI on `c4b3c0745fa28a17bc6a93627d9be316dfca6f07`.

**Next ordered task:** isolated D1 concurrency and ambiguous-response testing for two simultaneous fulfillment requests on one accepted order. Required result: one allocation, one `commission_allocated` event, four exact component accruals, one fulfilled transition, and no duplicate or partially committed child-ledger entries. Until this is proven, record live concurrency as unverified. No deployment, production data mutation, payout, reserve release, or settlement is authorized by this test work.

## P0-A task 1 completion record — TAHAWY source-to-UI inventory — 2026-11-06

Repository inspection is recorded in `docs/TAHAWY-SOURCE-TO-UI-INVENTORY.md`. The inventory covers exact TAHAWY arithmetic, four commission component accruals, Association rewards, Budget Surplus TAHAWY, the aggregation book, account-scoped API functions, and inspected dashboard/developer route consumers.

Confirmed constraints and gaps:
- The aggregation book currently accepts only Association TAHAWY and registration-tree reward source types; it does not support direct source claims from the project or transaction-referral commission components.
- The claim writer is deliberately restricted to EGP with two minor digits. This is fail-closed behavior while authoritative currency precision metadata is unavailable; do not generalize it.
- The account status reader groups by currency context but fails closed when FX provenance is present because FX-aware aggregation is not implemented.
- The direct-live-currency choice is explicitly rejected by the current writer. There is no complete account-level cash settlement writer.
- No dedicated SWENETR wallet/issuance ledger or connected user wallet UI was identified. The owner-only developer page is a Budget Surplus report, not an account wallet.
- The aggregation helper's historical planned SWENETR ratio is not a reconciled denomination. Any derived units remain planning-only; threshold choice, issuance, trading, and cash settlement remain disabled.

**P0-A task 1 status:** source inventory documented; exact-head CircleCI for the inventory and register commits is pending at this record. This is not production verification.

**Next dependency-ready task — P0-A task 2:** trace every source writer and every currency-precision metadata provider into the TAHAWY source rows. Reconcile the existing EGP-only guard with the authoritative currency precision registry plan, identify missing immutable minor-digit snapshots at each source, and add tests for mixed currencies and precision contexts before any multi-currency write support. Keep source-type eligibility (project share and transaction-referral components) explicitly unresolved until the approved wallet policy mapping is reconciled; do not infer eligibility or alter balances.


## P0-A task 2 progress — source writer and precision provenance trace — 2026-11-06

The active writer/migration trace is recorded in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`. Confirmed:

- New product/order and buyer-paid commission snapshots remain EGP-only; migrations 0153/0154 bind the immutable order snapshot to its allocation.
- Fulfillment writes four held TAHAWY commission component rows; Association TAHAWY and both minor-unit/TAHAWY Budget Surplus rows derive currency from the allocation.
- Registration-tree and transaction-referral reward rows preserve currency and immutable allocation lineage; registration-tree also stores exact TAHAWY, but neither reward schema has a precision-registry release.
- The aggregation claim writer is EGP-only and stores literal 2 digits; preserve this fail-closed boundary.
- Reporting FX resolves precision through runtime `Intl`, persists digits and rate/rule context, but does not pin a currency metadata release. Settlement remains rejected.

**P0-A task 2 remains IN PROGRESS.** Missing source-time precision snapshots on downstream ledgers are not permission to infer historical values. Next: finish the repository-wide writer/read call graph, inspect the runtime diagnostic artifact, and resolve authoritative dataset/version/licensing before proposing an additive precision-context schema. Keep `legacy_unknown`, EGP-only product creation, and all no-settlement/no-issuance gates intact. No code or financial behavior change is authorized by this audit.


### P0-A task 2 — call-graph completion findings and remaining gate — 2026-11-06

The follow-up source call-graph findings are recorded in docs/CURRENCY-PRECISION-WRITER-INVENTORY.md. The product creation path remains EGP/2-digit only. The only application use of runtime currency precision metadata is the merchant-authenticated fulfilled-order reporting conversion service; commission/referral/Association/TAHAWY/Surplus ledgers do not call it. Gold and TAHAWY FX helpers accept precision from callers and are not precision authorities. No exchange-rate snapshot creation writer was found in the inspected application API.

**New risk recorded:** runtime ICU/Intl precision can disagree with the existing diagnostic source-labelled vectors for some codes. Reporting conversion is not settlement, but a mismatch can still misstate a reporting amount. Do not expand or reuse this helper for ledger accounting. The diagnostic vector is not a licensed, origin-authenticated production registry.

**Next gate:** establish the source/approval lifecycle of exchange-rate snapshots and obtain an owner decision on whether non-EGP reporting conversions should be disabled pending approved precision metadata. No runtime change is authorized by this audit. Preserve EGP-only product creation, historical immutability, no issuance, no cash settlement, and no currency expansion.


### P0-A task 2 — FX snapshot provenance dependency — 2026-11-06

Migration review confirms exchange_rate_snapshots does not carry precision digits or a registry version; gold_reference_price_snapshots carries digits but no registry version or provider-approval proof; currency_conversions persists observed digits but not the metadata release that produced them. Migration 0074 validates linkage of TAHAWY FX evidence to its source currency and timestamp, not provider authenticity.

The inspected application API reads a selected exchange-rate snapshot but has no snapshot ingestion writer. The source/approval path for exchange-rate and gold-reference rows remains an explicit dependency. Next, trace the trusted insertion/approval mechanism (including external jobs/manual administration) before designing any schema changes. Do not infer quote authenticity from rate_source text. No settlement or issuance activation.


### P0-A task 2 — owner decision: temporary non-EGP reporting target block — 2026-11-06

**Decision:** Approved by the project owner on 2026-11-06. New reporting conversions whose target currency is not EGP are temporarily disabled until an authoritative, versioned currency-precision source and its provenance/licensing are approved.

**Implementation boundary:** enforce the target-currency restriction in both the fulfilled-order reporting orchestration and the persistence writer, before any historical-retry reuse path. Keep the existing EGP-target reporting path. Do not change source order currency rules, product creation, commission arithmetic, FX snapshot ingestion, or any settlement/issuance behavior. Existing immutable conversion rows remain stored and readable through read-only history paths; a create/retry request must not use a historical non-EGP-target row to bypass the temporary block. No historical rows are rewritten or deleted.

**Acceptance evidence required:** EGP-target conversion creation and exact retry still work; non-EGP target creation is rejected at both server orchestration and writer boundaries; a non-EGP-target historical row remains readable through the read-only lookup path but cannot be returned as success by a create/retry operation; no writes occur on rejected requests. CircleCI must pass on the exact resulting head. This is a temporary reporting-integrity safeguard, not removal of multi-currency support.


### P0-A task 2 — temporary reporting guard completed; ingestion provenance remains blocked — 2026-11-06

The approved non-EGP reporting-target restriction is implemented in the reporting orchestration and persistence writer, before historical retry reuse. EGP-target reporting remains enabled; immutable history is preserved and remains available through read-only lookup. The separate comparison purpose is unchanged. Regression tests were added, and CircleCI `ci/circleci: verify` passed on implementation commit `72395cfcd67e312905e619946db65c96f7047190`.

Evidence records: `docs/P0-A-NON-EGP-REPORTING-GUARD.md` and `docs/P0-A-FX-SNAPSHOT-INGESTION-AUDIT.md`.

**Next dependency:** identify the real operational ingestion/import/approval path for exchange-rate and gold-reference snapshots, including provider authentication, trusted server-controlled allowlist configuration, source response evidence/digest, precision metadata release, and owner review. The inspected application API has no snapshot writer; the FX source allowlist/evidence helpers are not wired into a production ingestion caller. Do not create guessed snapshots, retrofit legacy provenance, seed a currency registry, or re-enable non-EGP reporting until this dependency and the separate dataset licensing/authority gate are resolved. No settlement or issuance activation.


## 2026-11-06 — P0-A FX and gold source candidate strategy

The next source-selection dependency is documented in `docs/P0-A-FX-SOURCE-SELECTION-AND-EVALUATION.md`. Use a multi-source architecture rather than treating one vendor as authoritative for all price domains: Xe is the preferred global FX reference candidate for controlled evaluation; CBE official rates are the EGP reference candidate; LBMA is a licence-gated gold benchmark; OER is a comparison candidate but its free plan is not presumed eligible for business software.

This is evaluation-only. No provider is production-approved, no API credentials/accounts/licences are connected, and no paid spend is authorized. First obtain permitted real sample data and compare aligned pairs/series against explicit thresholds. Verify CBE ingestion permissions and LBMA licence requirements. Do not implement a snapshot writer or precision-registry seed until the source, legal terms, authentication, precision release and owner approval are evidenced.

Keep the existing non-EGP reporting guard. Keep reference/reporting rates separate from settlement quotes. Preserve immutable history. The earlier deal-local → gold → cross-rate fallback policy is not superseded by this note; review it separately before any code change. P0 Worker/D1 and migration acceptance remains ahead of unrelated P2/P3 work, and no payout, settlement, issuance or deployment is authorized.


## Owner-approved change — normalized registration-referral tree weighting — 2026-11-07

**Status:** OWNER-APPROVED POLICY; implementation remains BLOCKED pending versioned historical compatibility.

The owner selected normalized distribution of the complete pool assigned to each eligible vertical ancestry subpath. For n verified beneficiaries in root-to-leaf order, relative weights are 2^(n-1), 2^(n-2), ..., 2, 1. Thus two levels use 2:1; three levels use 4:2:1. The immediate lower level has half the relative weight of its parent. Largest-remainder apportionment preserves every integer minor unit / TAHAWY unit; ties are resolved deterministically root-to-leaf.

Apply the weighting separately after the existing channel/subpath allocator has assigned each vertical subpath's pool. Do not combine merchant-vertical and customer-vertical subpath pools or transfer value between them in the tree splitter. Horizontal stockout/reroute remains a separate merchant-only channel with its own distribution rule. This approval does not change eligibility, pool sizes, channel allocation, or the 50/20/20/10 commission split.

**P1 ordered change-impact plan (after active P0 Worker/D1 and migration acceptance, and after the referral-chain identity dependency):**
1. Add a dedicated immutable tree-weighting version to the order snapshot at placement. Do not overload commission split, referral-channel, or referral-edge versions.
2. Preserve the current ascending 1:2:4 root-to-leaf algorithm as the legacy interpretation for existing orders/allocations/rewards/settlements. New orders alone receive the owner-approved parent-half-child version.
3. Copy the order version unchanged into the allocation at fulfillment and into every tree reward/settlement evidence record. Add database equality/immutability guards.
4. Make preview, materialization, replay, and read-back select the splitter strictly by persisted version. Missing/unknown versions fail closed.
5. Add populated migration tests for existing orders, allocations, held rewards, and committed settlements; test pre-deployment accepted orders fulfilled after rollout; test new 2:1 / 4:2:1 minor-unit and TAHAWY distributions, deterministic remainders, retries, reversals, reserve conservation, and no payout reinterpretation.
6. Do not enable payout, release reserves, alter production data, merge, or deploy as part of this change.

**Implementation status — 2026-11-07:** the versioned weighting implementation and immutable snapshot chain are now present on fix/commission-reserve-terminal-states: historical v1 remains root-to-leaf 1:2:4; current application-created orders explicitly snapshot v2 root-to-leaf 4:2:1; fulfillment copies the order version into allocations; the owner settlement preview/materializer/read-back use and persist that exact version. Migration 0161 adds guarded version columns to orders, allocations, tree rewards, and settlement headers. All implicit defaults remain v1 so older workers cannot mislabel legacy arithmetic as v2; a legacy worker attempting to process a v2 order is blocked by equality guards. The edge-level referral_tree_edges.rule_version and allocation-level referral_channel_rule_version remain separate concepts. Exact-head CircleCI validation is tracked in docs/EXECUTION-REGISTER.md.

The three-entitlement same-product stockout compensation requirement remains a separate unresolved P1 item; do not infer it from the three-route-attempt cap or Association eligibility.


## Owner clarification — registration-referral beneficiary set — 2026-11-07

A registration-referral event rewards only the actual verified ancestor chain of the newly registered account: at most one account per ancestry level, in root-to-leaf order. It does **not** distribute the event's pool across all accounts sharing a depth/level, siblings, cousins, or other accounts outside that specific chain. Apply the approved normalized geometric weights only to the verified ancestors in that chain. Missing, ambiguous, duplicate, or cyclic ancestry fails closed; do not invent peer beneficiaries. This clarifies the beneficiary set without changing the approved pool, 2:1 / 4:2:1 weighting, channel allocation, historical versioning, or payout gates.


## P0 integration gate — referral PR migration conflicts refreshed 2026-11-07

The separate referral PR lineage (#60, #64–#72) is not safe for bulk integration into the active `fix/commission-reserve-terminal-states` branch. The conflicts are not limited to one migration: #65/#66 compete for migration 0150; #65 and #68 compete for 0151; and PR #72 adds migrations 0153, 0154, and 0155 whose numeric prefixes are already occupied on the active branch by the buyer-paid order snapshot, allocation/order guard, and referral-channel rule-version migrations. PR #64's 0146/0147 route-chain schema also differs from active migration 0136's order-scoped journey model.

Do not overwrite or renumber any existing migration. Any chosen feature must be ported to a new unique migration number after dependency and populated-data review. PR #72's customer-ancestry exclusion is not authorized by the separate owner decision excluding customers from horizontal transaction referrals; vertical registration-referral eligibility must remain independently governed. See the exact filename, patch, and policy-boundary audit in `docs/REPOSITORY-INVENTORY-AND-RECONCILIATION.md`.


## P0-A CBE diagnostic progression — 2026-11-07

The isolated diagnostic branch now passes both basic local Workerd transport and strict live-table structure checks. It captures the bounded official table fragment and validates one table, exact Currency/Buy/Sell headers, 18 reviewed unique currency labels, 19 total rows including the header, four-decimal Buy/Sell strings, positive values, Buy ≤ Sell using scaled `BigInt`, explicit publication date, and JPY-100 unit metadata. Exact diagnostic commit `aea4c28d8963cc7049e8a884cf3029f809a9d9fd` passed CircleCI. The table and parsed summary are stored as CI artifacts but have not been independently inspected byte-for-byte in this review. This remains a diagnostic-only live-source contract check, not the production parser or immutable fixture-backed test. Keep P0-A gated on raw artifact review, a pinned source fixture, parser regression tests, freshness policy, and production-runtime validation. No FX provider/cache/display conversion is enabled.


## CBE diagnostic exact-head correction — 2026-11-07

The first diagnostic extractor was over-escaped and its earlier green checks do not prove table extraction; that evidence was explicitly withdrawn. The corrected extractor and runner passed exact-head CircleCI on isolated diagnostic commit `eddafd7a7534c33813b566547b9fc448a0ea5ee8`. The successful job establishes the bounded live table fragment passed strict structural assertions (one table, exact headers, 18 unique reviewed rows, four-decimal positive Buy/Sell values, exact integer ordering, publication-date presence, and JPY-100 scale). CI artifacts were generated but have not been independently reviewed or pinned as a fixture. The P0-A gate is therefore narrowed to artifact review, immutable fixture-backed parser tests, freshness policy, and production-runtime validation; no production provider/cache/display conversion is enabled.


## P0-A parser milestone — strict CBE parser and live Workerd check — 2026-11-07

A pure read-only parser now exists at `src/lib/commerce/cbe-official-rates-parser.ts`, with normalized-fixture regression tests. It validates official-series identity, explicit EGP denomination, matching publication/last-updated dates, exact 18-row table contract, known unique currencies, decimal precision, exact Buy/Sell ordering, and JPY-100 unit scale. Active-branch CircleCI passed on `0fd2798bae14c4356e5ef9e617a9f981e3e07888`. The same parser also ran against the live official response inside isolated local Workerd and passed the diagnostic exact-head CI on `c1cdd347baf98c9d1fb8efc421faf65cf606fac5`.

Remaining P0-A gates: inspect and pin the raw table artifact; define a source-date freshness threshold that safely handles Egyptian weekends/holidays; test stale/missing dates; and separately validate production Worker egress. The parser is not wired into product display, no provider/cache/UI is active, and FX remains outside all financial systems.


## P0-A freshness primitive — policy still open — 2026-11-07

A pure date-only freshness helper now requires an explicit maximum age and Egypt-local current date, validates calendar dates, and rejects future observations. Its focused tests passed CircleCI on `d289d1b47ebe63f7d5a9aca1a5a895acf30217e7`. It intentionally has no default threshold and does not infer Friday/Saturday weekends or public holidays. Keep provider activation blocked until the owner-approved age/weekend/holiday policy is supplied and freshness is wired into the display-only path.


## P1 follow-up — exact equal-share remainder handling for horizontal transaction referrals — 2026-11-07

**Observed discrepancy:** the legacy distributeTransactionReferralPool path divides the pool by the number of eligible prior merchants using integer floor shares and leaves any indivisible remainder undistributed for Budget Surplus. The V3 planner currently routes horizontal merchants through generic largest-remainder apportionment, which awards a leftover minor unit/TAHAWY unit to the first merchant in route order (for example, 99 minor units across two merchants becomes 50/49). That is not strictly equal entitlement.

**Approved policy boundary:** horizontal transaction referral remains equal-share among the verified prior participating merchants, with the final executing merchant excluded. Every eligible merchant receives the same integer amount. Any indivisible remainder stays in the horizontal transaction-referral component and is reclassified to Budget Surplus; it must not be awarded to one merchant by route-order tie-breaking or transferred into a vertical registration-referral subpath.

**Implementation completed:** the V3 minor-currency and TAHAWY horizontal allocators now use exact floor-equal shares. Indivisible remainder is emitted as a horizontal Budget Surplus line; it is never awarded to the first merchant by route-order tie-breaking. Vertical registration-tree weighting and its root-to-leaf largest-remainder behavior are unchanged. Regression coverage verifies 99 minor units across two merchants → 49/49 plus 1 surplus, 101 TAHAWY across two merchants → 50/50 plus 1 surplus, exact pool conservation, and existing zero-remainder/one-recipient/no-beneficiary cases. Exact-head CircleCI validation passed for the allocator isolation/refactor commit 9cfd6262629387eb652f049843743e09c6253b72 and the final documentation head 34477c30799e8b5b849b6a9eaf76b739be75cb6f. No commission percentages, beneficiary identities, route order, or payout gates changed.


## 2026-11-07 — P1 V3 referral-ledger gate ordering

The current P1 referral work remains preparation-only. Migration 0168 establishes the V3 enrollment ownership boundary against six legacy V2 posting families; the reserve update lock checks source and destination allocation IDs; and the atomic composer requires typed capabilities from all four mandatory batch guards. Exact-head CircleCI passed before the architecture/master-plan checkpoint was appended. The V2 `updateOrderStatus` path remains active and V3 is not wired live.

An additional cross-ledger audit identified an unresolved TAHAWY-only referral entitlement gap: component-level accruals exist, but the current aggregation book does not accept horizontal transaction-referral entitlements and minor-zero reward rows cannot be created under the positive-amount guard. Keep this as a design gate; do not change recipient attribution, denomination, reserve identity, or payout behavior without the owner's explicit decision.

Release order remains: settle TAHAWY-only entitlement design; run hosted D1 concurrency tests; complete typed V3 handler adapter and compatibility proof; run populated migration/replay/rollback tests; then seek explicit release approval. No deployment, V3 settlement, payout, or issuance is authorized by this checkpoint.

## 2026-11-08 — P1 V3 handler integration status clarification

The prior checkpoint's phrase "complete typed V3 handler adapter" is now satisfied in code: `updateOrderStatus` delegates to the shared V3 atomic batch planner only behind the exact protected Worker binding value `SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED="true"`. Missing or noncanonical values leave V2 as the default path. The planner is covered by SQLite migration integration for both route states and rollback on route/role drift; V3 fulfilled-order replay now validates immutable original source pools rather than applying V2 transfer semantics.

This is an opt-in integration seam, not a release or activation. The Worker binding has not been configured, the deployed server-function/D1 branch has not been exercised, hosted D1 concurrency remains unverified, and the TAHAWY-only recipient entitlement gap remains an ordered design gate. No live V3 activation, reserve release, reward posting, or payout is authorized.

### 2026-11-08 — Local Worker RPC proof added; hosted D1 gate remains separate

The actual opt-in `updateOrderStatus` branch has now been exercised through the built local Cloudflare Worker RPC transport with a disposable local D1 database and a test-only exact-`"true"` binding. The scenario verifies a vertical-only registration path, preserved 5/5 V3 source pools, no legacy V2 referral materialization, and an unchanged successful fulfilled-order replay. CircleCI passed on `3058d73964f7b33984c94cec9e5f50177634e006`.

This closes the local Worker integration gap only. It does not close hosted D1 concurrency/transaction isolation, production binding inspection, the TAHAWY-only recipient/aggregation design gate, or release approval. Keep the production binding unconfigured/default-off and preserve V2 as the default live path.

### 2026-11-08 — V3 referral TAHAWY aggregation source approved and implemented

The owner approved horizontal referral TAHAWY joining the same TAHAWY aggregation book as vertical registration-referral TAHAWY. V3 reward-line source support is implemented with immutable source identity, exact owner/amount/currency/order/settlement/reserve guards, idempotent account claims, and owner-only plan preparation. Local Worker RPC and CircleCI passed on `0676954922ad2297614648bf8d392e39704dc783`.

This is record-only aggregation, not payment. Keep the V3 referral reserve held, all component accruals held, SWENETR issuance disabled, and live-currency settlement disabled. Hosted D1 and platform deployment settings remain separate verification gates.


### 2026-11-08 — cashless TAHAWY-only V3 settlement/claim completed; next gate remains P0 acceptance

The previous open-gate notes describing TAHAWY-only beneficiary settlement/aggregation as unimplemented are superseded by the current branch implementation. Migration 0180 adds cashless TAHAWY-only settlement headers, source-attributed beneficiary lines, and full-source-pool transfer records. The existing account-scoped TAHAWY aggregation book accepts the new source type, with zero minor-unit source amount, preserved EGP source currency, exact beneficiary/hold/order/settlement guards, idempotent claim, cross-account rejection, and exact reversal compensation. V3 fulfillment can now enroll and settle positive TAHAWY pools even when both minor-unit referral pools are zero, without creating a cash reserve. A real local Worker RPC test covers a one-minor-unit sale with zero rounded cash commission and positive exact TAHAWY through fulfillment, owner preparation, beneficiary claim, replay, and cross-account denial.

CircleCI `ci/circleci: verify` passed on exact code/test/RPC head `fb096b73704ea2eb346263faa832f2025f18b8f5`. This closes the cashless TAHAWY recipient/claim implementation gate on the target branch, not the hosted D1 or production gates.

**Next dependency-ordered workstream:** return to P0 repository/migration acceptance: reconcile the complete active-branch migration/trigger/FK inventory and numeric-prefix collisions; validate branch/PR dependencies without mass-merging; expand populated historical migration/replay/rollback fixtures; and verify hosted D1 concurrency/isolation plus production Worker default-off configuration. Keep V2 as the default and V3 opt-in. No payout, FX conversion, live-currency movement, reserve release, SWENETR issuance, merge, or deployment is authorized without the remaining evidence and explicit owner release approval.


### 2026-11-08 — horizontal stockout entitlement implementation closed; P0 release evidence remains

The earlier P1 design checkpoint stating that stockout entitlement persistence and Worker integration were not implemented is superseded. Migrations 0162–0164 now provide aggregate merchant/canonical-product stockout episodes, append-only restock events, and immutable fulfillment-time eligibility/entitlement decisions. The authenticated restock RPC updates stock and records the exact event atomically; explicit restock closes the episode, while cancellation restoration does not. Eligibility is independently rechecked in SQL against three prior fulfilled sales, exact verified product identity, aggregate stock, route-hop membership, episode counter and unique sequence. Only prior route merchants can qualify; the final executing merchant is excluded. The route-attempt cap and post-stockout entitlement cap remain separate counters.

The local Worker RPC harness now exercises owner restock, exact replay, changed-payload rejection, cross-merchant denial and episode closure. The complete configured CI suite and local Worker harness passed on exact code/test/RPC head `d8540df935b65752801bb4d5e6b0bb90ad847e85`. The P1 implementation gate is closed at the local/CI evidence level.

**Next dependency-ordered P0 work:** do not merge or rebase the highly diverged working branch. Continue with populated migration-history coverage and a documented rollback/recovery rehearsal strategy (the repository currently has no down-migration/rollback runner); then pursue hosted D1 concurrency/isolation and production-generated Worker binding inspection through an isolated, authorized environment. V3 remains opt-in, V2 remains default. No payout, reserve release, production migration, merge, or deployment is authorized.


### P0-A — Customer display-currency preference and provider-neutral FX quote boundary — 2026-11-08

**Implemented and CI-verified on the active branch; no FX source activated.**

- Customer-only display currency preference is stored independently from commerce/accounting currency. NULL means original merchant-listed price only. The allowlist is EGP plus the 18 direct CBE display currencies; role and allowlist constraints are enforced in migration 0181 and authenticated API handlers.
- The customer account page explicitly states that the preference does not change merchant price, order currency, commission, collection, settlement, or payout. Product cards continue to use the original merchant-listed currency/amount formatter; no converted amount is rendered.
- A provider-neutral, read-only quote contract validates the exact requested target, source ID, pinned HTTPS provider host, bounded metadata, exact BigInt rational rate, timezone-qualified publication/retrieval timestamps, retrieval ordering, source class, market session, freshness, and direct/non-derived status. Commercial source approval is checked before adapter invocation. CBE official source is owner-approved for limited indicative display; the other nine reviewed candidates remain blocked.
- Exact presentation arithmetic and lossless decimal-token-to-rational parsing are isolated pure helpers with focused tests. A future adapter must preserve the provider's original decimal token; it must not coerce a JS number back to text and claim lossless precision.
- ExchangeRate.dev is the strongest candidate found so far for display-only commercial use: its current Terms allow Free-plan commercial display with visible linked credit, while prohibiting raw/derived data redistribution without a separate agreement. EGP upstream provenance, EGP pair availability, caching conditions, and current plan-document consistency remain unverified; it is therefore blocked in the runtime policy.
- Daleelak Free lacks the commercial licence; ExchangeRate-API Open prohibits redistribution/programmatic exposure; CBE/Frankfurter/AllRatesToday remain blocked under their respective unresolved rights/provenance conditions.

**Verification:** CircleCI ci/circleci: verify passed on the latest architecture checkpoint preceding this note; the code/test changes are covered by exact-head CircleCI runs. No live provider request, key registration, cache, scheduled ingestion, customer conversion, financial writer, public deployment, or production FX path was enabled.

**Next ordered gates:** (1) obtain provider-written confirmation of ExchangeRate.dev EGP upstream provenance/rights and product-display caching conditions, or identify another source with explicit equivalent rights; (2) perform a bounded, authorized EGP/USD API response inspection only after source approval; (3) implement a server-only adapter preserving raw decimal tokens and provider observation metadata; (4) fixture-test EGP directness, stale/fallback/derived behavior, rate limits, attribution, and original-price fallback; (5) add customer-facing converted display only after the provider gate and UI review. Do not change order/commission/ledger/reserve/wallet/settlement/payout currency behavior.


## 2026-11-08 — Customer product-list CBE display integration

The customer storefront read path is now wired for the previously owner-approved, limited CBE display-only scope. `listProducts` first loads the original merchant-listed products, then checks the authenticated session and `customer` role, reads that customer's nullable display-currency preference, and exits unchanged for anonymous users, non-customers, NULL preference, EGP identity, or an unsupported code. For an opted-in customer with a supported foreign display currency, it sets `Cache-Control: private, no-store`, fetches the CBE Official Exchange Rates page exactly once for that server request, and enriches eligible EGP products in memory using the validated CBE Sell-side quote and CLDR-49 presentation precision. It does not persist or cache the rate observation. All original `price_minor` and `currency` fields remain unchanged; non-EGP products remain unchanged; unavailable, stale, unsupported, or invalid quotes omit only the secondary amount and retain the merchant price.

The home product cards now show the merchant-listed price as the primary amount and, only when the optional server result exists, a secondary approximate amount with CBE Sell-side attribution and publication date. The CBE source link points to the official CBE rates page. No checkout/order/commission/ledger/reserve/wallet/settlement/payout code was changed. The customer's preference remains a presentation setting only and is not copied into any transaction record.

Regression coverage now includes the pure enrichment helper (original-price immutability, non-EGP preservation, EGP identity/unsupported currency fallback, unsafe amount fallback, stale observation fallback) and a source-level API guard (single CBE fetch and enrichment call, customer-role gate, allowlist check, private no-store header, no database writes or Cache API). The exact-head CircleCI run for the current integration checkpoint must be recorded separately after the latest test change. No browser visual/E2E test or production deployment is claimed.

**Operational constraint:** direct CBE retrieval occurs once per opted-in customer product-list request, with no cross-request cache. Do not add shared cache, persistence, scheduled ingestion, rate tables, or aggregator provider without a separate owner decision. The display amount is informational only and must never flow into order placement or financial calculations.


## 2026-11-09 — Market-review backlog intake (proposals only)

The global commerce review is recorded in `docs/MARKET-RADAR-2026-11-09.md` and summarized in the Master Plan. Its additions are **PROPOSED**, not owner-approved implementation work. They must not interrupt the active P0 repository/migration/Worker-D1 sequence or the ordered P1 financial, referral and Association gates.

After those active gates are accepted, the market backlog is dependency-ordered as follows:

1. **P1 safety prerequisite for future agentic checkout:** Agent Purchase Quality & Abstention Gate — requirement extraction, clarification, authoritative offer revalidation, explicit no-buy, approval and repeatability tests. No agent-created order may be enabled without this gate.
2. **P2 contract design:** Product Identity & Trade-Compliance Passport; Agent Identity/Consent data contract; B2B Buyer Organization and purchase-order contract; C2C media/condition provenance; agent-channel attribution events.
3. **P4 external expansion:** UCP/ACP/MCP adapters, B2B procurement/payment-provider integrations, country-specific customs/landed-cost corridors, and optional retail-media monetization.

Existing architecture must be extended, not duplicated: Smart Commerce Orchestrator and Multi-Agent Business OS; Integration Strategy; Unified Product/Inventory/Order core; B2B Purchase-to-Pay; supplier and alternative-route modules; C2C trust/reputation; Marketing Brain; and the previously recorded Live Commerce/Shoppable Events concept.

Before any proposal is promoted to implementation, complete the normal change-control checklist: owner approval, source-of-truth and contract mapping, security/privacy/financial impact, legal/provider permissions, cost assessment, acceptance tests, rollback/compensation design, and exact-head evidence. Public protocol specifications do not grant partner eligibility or permission to automate a third-party platform. No production payment, FX transaction pricing, payout, paid plan, deployment or public release is authorized by this intake.


## P0 migration rollback/recovery rehearsal — 2026-11-09

A design-only recovery protocol is recorded in `docs/P0-MIGRATION-ROLLBACK-RECOVERY-REHEARSAL.md`. It distinguishes forward corrective migrations from destructive whole-database point-in-time restore, requires populated legacy fixtures and deterministic failure injection, and keeps every hosted/production operation behind a separate owner authorization. Cloudflare Time Travel/export limitations and database-version checks are recorded with official references.

**Status:** DESIGN RECORDED; no restore, export, remote query, migration, or recovery rehearsal has been executed. Next: expand populated pre-migration fixtures for each relevant table rebuild/backfill and rehearse deterministic interruption/forward repair against disposable local D1. Hosted D1 concurrency and production Worker default-off inspection remain separate gates.


## 2026-11-21 — Repository integration graph checkpoint

The active repository has 79 branches and 58 open PRs, all draft. The current recorded PR dependency graph is acyclic and every PR head branch exists, but 33 PRs have recorded base SHAs that differ from the current head of the named base branch. Twenty-one branches have no open PR. These facts require a controlled per-chain reconciliation; they do not authorize mass merge, rebase, retarget, close, or branch deletion.

Integration acceptance order:
1. Refresh the exact head/base references and compare each stacked PR against its intended parent.
2. Identify superseded branches and duplicate work by content comparison, not by branch name or age alone.
3. Re-run exact-head CI after any base refresh/rebase.
4. Integrate only the dependency-ready chain, preserving the active target branch as the validated integration baseline until an explicit owner-approved integration decision.


## 2026-11-21 — Stale PR delta porting rule applied

The small unmerged deltas from draft PRs 36 and 38–41 were compared against the active branch. The applicable database guard/test changes were ported as additive current-branch work; the late-added Association amount guard was assigned migration 0269 rather than backfilled at 0133. PR 37's policy/design text remains unapproved and was not treated as an owner decision. The original draft PRs remain open and unmodified pending explicit integration cleanup.


## 2026-11-21 — Active integration branch versus main

GitHub compare at active branch code/documentation checkpoint `9905cd2fb4c6ff7c641aa775cc1046ad7e139d58` and `main` `0214b93d5c1311b72c0d97c5f629c8df5416187e` reports a **diverged** history: active branch is 9,112 commits ahead of main and 62 commits behind main, with common ancestor `b1e08979cee61f11e893c2d81a5cc980ea30956b`. This is a commit-graph comparison, not a merge-readiness verdict. The file diff is broad across CI, architecture documentation, API/runtime, tests, migrations, and UI. Do not merge or rebase the active branch onto main as a bulk action. Reconcile the 62 main-only commits by subsystem and dependency, then re-run exact-head CI and inspect financial/schema diffs before any owner-approved integration.


## 2026-11-21 — Main-only stockout route test delta: schema reconciliation required

A focused comparison of `tests/stockout-referral-routes-migration.test.ts` found materially different route-model assumptions between the active integration branch and `main`:

- Main file snapshot: blob `1560155da99b3b762d17519a08e7cf78f316db87` (3,160 lines).
- Active-branch file snapshot: blob `5895ee49aeb3992893b8a350f429dedddac02f41` (2,512 lines).
- The active branch carries `migrations/0136_stockout_route_journey_sessions.sql` (blob `c3d3e67c63f90a94ec607e85e8cfce3582de0cb2`) and tests the separate `stockout_route_chain_sessions` / `stockout_route_chain_hops` journey model.
- The main-only populated DDL-rebuild test instead constructs the legacy `stockout_route_chains`, `stockout_route_hops`, `stockout_route_legacy_hop_links`, `stockout_route_order_snapshots`, and related graph. The main ref does not contain the active branch's migration 0136 at the inspected ref.
- Main's new test introduces an alternate `product_inventory_restock_events` / `source_restock_epoch` contract. The active branch's actual implementation is different: migration 0162 creates append-only `merchant_product_restock_events` and `merchant_product_stockout_episodes`; `restockMerchantProduct` writes the stock increment and immutable event atomically; route creation requires an open merchant-level episode. Migration tests and local Worker RPC tests cover restock replay, episode closure, cancellation distinction, and entitlement reset. The active design does not use the main test's event-table name or source-epoch field.
- Main's separate `stockout-route-epoch-rebuild-ddl-prototype.test.ts` explicitly starts with an empty route graph; its populated-data proof is a later test that assumes the legacy table family.

**Decision for safe reconciliation:** do not copy the whole main test file or the prototype test onto the active branch, and do not replace the active journey-session model with the legacy chain/snapshot model. These are not text-only test deltas: they encode different persistence contracts. First map the actual main and active migration definitions, restock event writers, route resolver, fulfillment evidence, and order snapshot readers; then port only behavior that is compatible with the owner-approved active model, using additive migrations and exact-head CI. No merge, rebase, retarget, or branch deletion was performed.


## 2026-11-21 — Main route-test checkpoint is failing and has unresolved schema prerequisites

- Main head inspected: `0214b93d5c1311b72c0d97c5f629c8df5416187e`; GitHub reports `ci/circleci: verify = failure` (job: https://app.circleci.com/workflow/b70248d5-09e7-4bf4-b9a0-593a2d74da65/job/39cca75a-404b-49ac-967c-75e9d90c0410).
- The main `package.json` runs `bun test tests/*.test.ts`, so the new stockout migration tests are included in the full test command.
- Main-branch code search for `CREATE TABLE stockout_route_chains`, `CREATE TABLE product_inventory_restock_events`, and `CREATE TABLE stockout_route_order_snapshots` returned test references but no migration/schema-definition file. The direct main-ref lookup for `migrations/0136_stockout_route_journey_sessions.sql` also returned 404; that migration exists on the active branch.
- The main-only tests insert into the legacy route-chain, order-snapshot, and inventory-restock-event tables. The active branch instead has the separate 0136 journey-session/hop model and corresponding tests.
- **Do not infer the exact CircleCI failure cause** from the status alone; the job log has not been independently inspected. The missing schema-definition evidence is a concrete prerequisite mismatch that must be resolved before considering those tests portable.
- Active branch code/test head `507fc63f6e55cbdcd3cbac9e4feed1d060493452` has `ci/circleci: verify = success`, including the disposable local D1 interruption rehearsal. This is not a comparison of identical test suites or a claim that main's failure is fully diagnosed.


## 2026-11-21 — Referral-settlement PR stack refreshed (65–70)

A fresh GitHub read-only snapshot shows all six PRs remain open Draft and unmerged. Current exact head statuses and branch comparisons:

| PR | Branch role | CI on current head | Comparison / finding |
|---|---|---|---|
| #65 | Tree path contributions + participant-evidence alternative | success | #66 vs #65 is diverged: 33 ahead / 43 behind; migration 0150 differs |
| #66 | Next-hop route-role target alternative | failure | Competing migration 0150; not a clean continuation of current #65 head |
| #67 | Manual held-referral writer | success | #66→#67 diverged: 22 ahead / 5 behind; its writer/test blobs are identical to the writer/test blobs later present in #69/#70 |
| #68 | Atomic settlement writer/materializer + 250bp migration | success | Clean descendant of #66 current head: 68 ahead / 0 behind |
| #69 | 250bp writer integration | success | #68→#69 diverged: 11 ahead / 40 behind; PR #69 was based at the older common commit `cdfc21e...`, not current #68 head `c0f68b7...` |
| #70 | Automatic fulfillment settlement + ambiguous-batch recovery | success | Clean descendant of #69: 65 ahead / 0 behind; therefore it inherits #69's unresolved 40-commit drift from #68 |

### Migration and implementation conflicts

- PR #65 introduces `0148_referral_tree_path_contributions.sql` and `0149_referral_settlement_v2_route_snapshot_guard.sql`. Those two migration blobs and `referral-tree-path-contributions.ts` are present across the #66–#70 branch family.
- PR #65's `0150_transaction_referral_target_and_participant_evidence.sql` is a different schema from PR #66's `0150_transaction_referral_target_and_route_roles.sql`. These definitions are not interchangeable.
- PR #65's `0151_referral_settlement_explicit_route_hop_identity_guard.sql` cannot share the same numeric migration slot with PR #68's `0151_commission_rate_250bp_versioned.sql`. The #70 path places the route-hop identity guard at `0152`, after the selected #66 route-role migration and #68 250bp migration.
- The `src/lib/commerce/referral-settlement-writer.ts` blob and `tests/referral-settlement-writer-sqlite.test.ts` blob in #67, #69 and #70 are byte-identical. #69/#70 extend the surrounding API/RPC integration; #70 additionally adds fulfillment-batch ambiguity recovery. #67's API/RPC changes are not byte-identical to the later branches, so the entire PR is not proven redundant.
- The active integration branch's `src/lib/commerce/referral-settlement-writer.ts` is a different 5.5 KB materialization-batch helper, not the 29 KB end-to-end writer used by #67/#69/#70. The active branch also lacks migrations 0148–0152 and the associated route-target/path-contribution modules. A same-path filename match is not proof of compatible implementation.

### Reconciliation decision

Do not merge, rebase, retarget, close, or delete any of these drafts in this pass. The selected route-target migration family appears to be #66's `0150` route-role model, followed by #68's `0151` 250bp migration and #70's `0152` explicit hop-identity guard. However, #69/#70 must first be reconciled against the 40 commits now present on #68, with file-level review of the overlapping atomic batch, materializer, orchestrator, readback, API, writer, and RPC harness. PR #67 should be treated as a partial port candidate because its core writer/test blobs are reused, not as a merge candidate. Keep all PRs Draft until one integrated stack has exact-head CI success and finance/legal acceptance.


### PR68 / PR69 / PR70 overlap drill-down

A reverse compare from PR #69 to PR #68 confirms the 40-commit side on #68 is substantive, not merely documentation drift. PR #68 adds the following modular settlement components and their dedicated tests; direct file lookups return 404 for these three modules on both #69 and #70:

- `src/lib/commerce/referral-settlement-materializer.ts` (20,972 bytes on #68)
- `src/lib/commerce/referral-settlement-orchestrator.ts` (7,062 bytes on #68)
- `src/lib/commerce/referral-settlement-readback.ts` (14,000 bytes on #68)

PR #68 also advances `referral-settlement-atomic-batch.ts`, its tests, the API, and the versioned 250bp migration. PR #69/#70 instead carry the older atomic-batch file plus the separate end-to-end `referral-settlement-writer.ts` implementation (same blob in #67/#69/#70), and layer automatic post-fulfillment invocation / recovery around that writer. Consequently #70's green CI proves its own branch, not the missing #68 modular readback/materializer/orchestrator implementation. These are two different settlement execution designs that require behavior-level reconciliation before selection.


### Commission-rate snapshot schema conflict in PR68–PR70

The active branch and PR68–PR70 use different versioned rate representations:

- Active branch: migration `0133_versioned_commission_rate_rebuild.sql` stores `commission_rate_rule_version`; it preserves any pre-existing source rows as v1/100bp, but blocks new allocations from using the old split and requires the active 50/20/20/10 split to use v2/250bp. `commission-allocation.ts` computes new commission at 250bp.
- Active branch: migration `0134_commission_rate_restatement_preview.sql` and owner-only endpoints calculate and record a restatement *preview* from a source v1 row to v2/250bp. The preview explicitly creates no receivable, collection, payable, settlement, or balance movement. This is not an active 1% rate for new orders.
- PR68–PR70: migration `0151_commission_rate_250bp_versioned.sql` instead adds `commission_rate_basis_points` and `commission_rate_version`, defaults existing rows to 100bp/v1, and allows 100/250bp. Its v2 split trigger requires 250bp for new v2 allocations. The PR70 calculation module also retains a deprecated 1% helper for historical compatibility while the current calculation uses 250bp.

**Integration constraint:** do not apply PR68–PR70 migration 0151 directly on top of active migration 0133 as if they were additive independent fields. They represent overlapping commission-rate snapshots with different column names and constraints. First reconcile the canonical schema and preserve the owner requirement: future launched sales use 2.5%; no current buyer charge, project receivable, collection, payable, or settlement is created by the policy change or a preview. Any historical restatement remains preview-only unless a separate explicit financial authorization is given.


## 2026-11-24 — Whole-repository audit reset and controlling execution order

This section is the current execution checkpoint. It supersedes older priority snapshots in this document and in the historical `ARCHITECTURE-EXECUTION-ORDER.md`; it does not erase accepted requirements or historical evidence. Update existing canonical records rather than creating another parallel tracker.

### Verified repository snapshot

- Audited ref: `fix/shared-commission-payer-split-20261124`, HEAD `982061a19d8cc7131a6e91c4d7152d9a1ee9e78f`.
- Recursive tree: 1,587 paths; 267 SQL migration files; 200 test files matching checked-in test filename patterns; 134 documentation files.
- GitHub: 88 branches; 65 open PRs, all Draft; 34 PR records have a base SHA different from the current head of their named base branch; 23 branches have no open PR. These are inventory facts, not deletion instructions.
- `main` is not the active development baseline: its tree has 779 paths, only migrations 0001–0004 and 10 test files. README states source migration is incomplete and the repository is not deployable. Primary Trade remains a separate, non-identical source.
- Active repair stack: PR #169 (`fix/shared-commission-payer-split-20261124`) → PR #97 (`fix/termux-verification-defects-20261122`) → `fix/commission-reserve-terminal-states`. CircleCI currently reports failure on exact heads #169 (`982061a...`) and #97 (`79c5168...`); causes are not established. No older green status is reusable for these heads.

### Corrected source-of-truth hierarchy

1. Explicit owner decisions and their effective scope.
2. Immutable transaction snapshots and policy versions for historical facts.
3. Current canonical policy/architecture documents, including the latest owner-policy reconciliation.
4. Current source, migrations and tests as implementation/evidence only.
5. Dated audits, historical execution plans, PR descriptions and UI copy.

The single active task queue is this document. `SWENETR-MASTER-PLAN.md` is the full vision; `EXECUTION-REGISTER.md` is the cumulative commit/test/CI evidence ledger; `ERROR-TRIAGE.md` is the active defect index; `KNOWLEDGE-BASE-INDEX.md` is the navigation authority. The older `ARCHITECTURE-EXECUTION-ORDER.md` remains historical and is not a second queue.

### Priority order — do not parallelize unrelated work

**P0-A — Restore one trustworthy integration baseline.** Reconcile PR #97/#169 exact-head failures, diagnose the failing CircleCI step from raw logs or reproduce it with exact output, and refresh the base/head graph before any merge decision. Port only proven, dependency-ready deltas from sibling branches. Do not mass-merge, mass-rebase, delete branches, or use `main` as a substitute baseline.

**P0-B — Finish the approved commission gate lifecycle.** New orders must always persist immutable v5 shared-payer snapshots (2.50% total; buyer 1.25%, seller 1.25%). The gate controls posting only. Gate-closed fulfillment must atomically persist a complete typed pending-vault entitlement/allocation envelope; reopening must promote it exactly once. Current source still gates snapshot creation on `commissionLaunchEnabled` and fulfillment still expects a normal allocation; the vault design is documented but not implemented. This is a source-backed P0 defect, not a completed feature.

**P0-C — Migration and data integrity.** Reconcile all 267 full migration filenames, seven duplicate-prefix groups, lexical ordering and trigger replacement dependencies; retain 0054, 0137–0152, 0169 and 0174 as historical gaps unless evidence proves otherwise. Expand populated legacy upgrade/rebuild fixtures and exact foreign-key/effective-trigger checks. Never rename or backfill historical migrations blindly. No remote/production D1 operation.

**P0-D — Runtime security and commerce acceptance.** Re-run the configured pipeline on the exact selected head; preserve the distinction between source-contract, SQLite, local D1, Worker/RPC, browser and hosted evidence. Verify authentication, authorization, order/idempotency, stock concurrency, cancellation/fulfillment races and rollback on the actual Worker with disposable D1. No production acceptance inferred from CI.

**P1-A — Financial policy and ledger conservation.** Keep the 50/20/20/10 destination allocation distinct from the 1.25%/1.25% payer split. Vertical 20% = 10% merchant ancestry + 10% purchasing-customer ancestry; sole-present verified path may receive the full vertical pool, while unverified evidence is held. Horizontal 20% is merchant-only and independent. No cross-mechanism transfer. Association is 10%. Current referral weighting is root-to-leaf V1 1:2:4:8:...; V2 4:2:1 remains historical only. Continue reversal, reserve, TAHAWY and Budget Surplus conservation review.

**P1-B — Lifecycle completeness.** Design and implement returns/refunds/disputes/chargebacks and post-fulfillment compensation before describing the money lifecycle as complete. Current order states do not yet establish a general refund/dispute workflow.

**P2 — Product/UI completion.** Only after P0/P1 contracts stabilize: complete role journeys, supplier onboarding, Store OS/POS, localization, accessibility, responsive UI and owner-control surfaces with real authorized data contracts.

**P3 — Release and expansion.** Source parity with primary Trade, hosted D1/Worker acceptance, backup/restore, legal/accounting/privacy/security review, cost review and explicit owner release approval precede any public deployment or financial activation. External integrations and scale work remain queued.

### Cleanup disposition

- Keep historical PRs and branches as evidence until file-level comparison proves they are redundant and their successors are accepted. A Draft title, old timestamp or mergeable flag is not sufficient.
- Do not delete migrations, tests, owner decisions, dated audits or failure records. Delete only empty/unreferenced placeholder artifacts or proven duplicate configuration after checking references.
- Do not create new audit documents for facts that belong in the existing index, execution register, migration map, test matrix or error triage.
- Whole-project completion percentage remains **not calculated** until each workstream has a reconciled denominator and exact evidence status.


## 2026-11-25 — Exact-head continuation checkpoint: V4 persistence boundary

This checkpoint supersedes earlier implementation-status statements above where they conflict. It does not change owner-approved policy or authorize financial activation.

### Verified repository state

- Active PR: #169, branch `fix/shared-commission-payer-split-20261124`, HEAD `094f8004963b6c4b5b278b1b4a1aa050adece804`, base `fix/termux-verification-defects-20261122`.
- PR #169 remains open, Draft, unmerged, and GitHub reports `mergeable=false`. Do not retarget, rebase, merge, or deploy as part of this task.
- Exact-head combined status currently reports `ci/circleci: verify = success` at `https://app.circleci.com/workflow/25c83377-af32-469f-a5f4-32d2ef753cdd/job/5ddcb123-7919-4fb9-956d-7fa2d5215e7b`. This is an observed hosted status only; no local test, lint, typecheck, build, migration execution, or populated-D1 acceptance was initiated here.
- The pending-vault path already writes a V2 destination plan, normalized pending destination lines, pending Budget Surplus mirrors, and an immutable commit marker. Post-commit inserts are blocked; fulfilled-order replay recomputes plan/evidence digests and reconciles persisted line and mirror totals.
- `referral-v4-settlement-plan.ts` contains pure ordinary-currency and TAHAWY V4 planners. They conserve independent vertical/horizontal pools, hold unverified evidence, send verified absence and equal-split remainders to Budget Surplus, and retain root-to-leaf 1:2:4 weighting. These helpers are not a persistence or settlement implementation.

### Newly confirmed integration gap

Migration 0281's normalized pending destination schema represents the V2 destination-plan line shape. The V4 planner emits a distinct referral-settlement line shape, including an unverified vertical hold with no selected side/subpath. There is no V4-specific immutable plan/evidence persistence record or commit proof that binds V4 output to the exact pending-vault evidence and source component lines. Reusing the V2 commit marker as if it proved V4 persistence would be incorrect. This is a schema and lifecycle gap, not permission to post funds.

### Controlling next work — sequential, no parallel feature work

1. Specify a V4 pending referral-plan persistence contract: exact source pools, V4 policy and tree-weight versions, order/vault identity, canonical evidence digest, plan digest, deterministic idempotency key, line cardinalities/totals, and explicit mapping for verified-present rewards, verified absence, fractional remainder, and unverified holds.
2. Ensure the persistence design preserves vertical and horizontal independence, excludes both transaction principals, and does not reinterpret old V3/V2 rows. The V4 plan must be reproducible solely from immutable vault evidence, not mutable referral/route state.
3. Add append-only, database-enforced V4 plan/line/commit records and atomic writer statements only after the mapping is unambiguous. Keep these as pending/unfunded classifications; do not create allocation, cash Budget Surplus, reserve release, payout, or settlement postings.
4. Add exact replay, duplicate, partial-write, tamper, currency precision/version, and concurrent retry contracts. Tests may be authored, but remain unexecuted while the owner pause is active.
5. Only after V4 persistence is complete should the separate atomic Budget Surplus posting and exactly-once promotion design proceed. Promotion remains disabled.

### Explicit non-actions

No tests were run; no migration was applied; no D1 state, currency registry, historical order, wallet, reserve, or financial ledger was changed; no collection, payout, settlement, reserve release, merge, or deployment occurred. The owner instruction to pause manual/automated test execution remains in force; hosted CI status is reported as observed, not manually triggered.


## 2026-11-25 — V4 pending persistence contract specified

The first sequential design step from the exact-head checkpoint is complete. See `docs/REFERRAL-V4-PENDING-PERSISTENCE-DESIGN-20261125.md` for the immutable envelope, V4 line/mirror/commit schema, source-V2 binding, currency-versus-TAHAWY unit separation, atomic write/replay contract, and fail-closed accounting invariants.

**Next implementation step:** add the V4 append-only schema and database commit guards, then the pure statement builder and focused source/migration contracts. Do not wire a promotion endpoint. The V4 records remain unfunded and the commission vault remains in `policy_review`. The schema must preserve V4's null-subpath unverified vertical hold rather than coercing it into a V2 destination row.


## 2026-11-25 — V4 currency persistence schema checkpoint

Migration 0285 now defines the first unfunded V4 persistence layer for currency minor units: a distinct plan envelope, normalized V4 lines, separate pending-surplus mirrors, source V2 commit/currency snapshot binding, independent vertical/horizontal conservation, exact canonical line matching, commit-time completeness, and append-only guards. A source-contract test file was added but not executed.

TAHAWY persistence is deliberately not included: the current pending-vault snapshot does not contain immutable V4 TAHAWY source-pool amounts. The next dependency is to persist those amounts and their own source digest before authoring a TAHAWY V4 table/writer. The V4 currency writer and replay verification remain the next implementation task. No migration application, financial posting, or promotion is authorized.


## 2026-11-25 — V4 statement builder complete; live evidence gate remains

Added `commission-pending-referral-v4-writer.ts`, a pure deterministic statement builder for the V4 currency-minor pending plan, normalized lines, separate pending Budget Surplus mirrors and commit marker. It performs no reads or writes. Added source-contract coverage for the migration and statement builder; tests remain paused and unexecuted.

Do not wire the builder into fulfillment yet. The current vault payload does not preserve the complete canonical V3 horizontal fulfilled-order route/event evidence, and guest orders do not fit the current V3 customer evidence type. The next required step is to extend the immutable fulfillment evidence envelope and define safe guest-customer absence semantics, then implement a strict payload parser/replay verifier. Reconstructing missing facts from mutable route tables is prohibited.


## 2026-11-25 — V4 database evidence constraints tightened

The 0285 V4 line insert guard now checks reward recipients against the canonical V3 evidence arrays stored with the plan, including the exact root-to-leaf depth index. It also checks that held lines correspond to unverified evidence, verified-absence surplus lines correspond to authoritative absence for that mechanism, and fractional-remainder lines correspond to verified-present participant paths. The guest-customer principal exclusion uses explicit NULL-safe logic.

The migration source-contract test now asserts these evidence-bound constraints. This is source review only; tests remain unexecuted and the migration remains unapplied.


## 2026-11-25 — V4 evidence provenance refinement and revised next priority

The prior checkpoint's statement that the vault omits the route-hop snapshot is too broad. The current payload already persists `routeIntent.path_snapshot_json` and its digest, plus the horizontal eligibility snapshot/digest and per-hop decisions. The next priority is therefore not to reread mutable route tables or duplicate these facts, but to build a canonical V4 evidence envelope that binds the existing immutable snapshots to the deterministic fulfilled-event key and verifies the exact event, route-vault evidence row, fulfilled session, intent, terminal hop, and path digest during replay.

The vertical ancestry evidence in the payload is collected at `accepted_preflight`; the existing V3 validator currently accepts only `fulfilled_order` sources. Add a distinct vault-bound preflight provenance rule and parser rather than relabeling the source. Guest-customer absence remains unresolved; do not synthesize a customer principal or route the pool as verified absent until a dedicated evidence contract is defined. Keep guest orders outside V4 persistence for now.

Revised sequence: (1) canonical authenticated-order evidence envelope/parser, (2) event/vault/session replay verifier, (3) source-contract tests authored but unexecuted, (4) only then wire the V4 writer into the same atomic fulfillment batch. Preserve the active test pause, keep 0285 unapplied, and do not activate financial posting or promotion.


## 2026-11-26 — V4 integration gate regression coverage

Added `tests/referral-v4-fulfillment-integration-gate.test.ts` to preserve the current fail-closed boundary while implementation continues. The test is source-only and has not been run. It prevents accidental invocation of the V4 writer from the existing fulfillment branch, prevents conflating accepted-preflight ancestry with fulfilled-order evidence, and prevents synthesizing a customer principal for guest orders.

The next implementation priority is now narrowed to the immutable evidence adapter, not another schema layer:
1. Capture full route-preflight hop facts (including hop IDs and predecessor links) alongside the existing canonical path and eligibility snapshots.
2. Generate and persist the exact planned fulfilled-vault evidence ID and fulfilled-event ID in the vault payload; insert those exact rows in the same atomic batch as order fulfillment.
3. Add a V4-specific evidence parser/provenance validator for authenticated orders. It must bind accepted-preflight ancestry to the exact vault payload and independently verify the committed route evidence row, fulfilled session, intent, terminal hop, event transition/count, path digest, and eligibility decision IDs on replay.
4. Only after parser/replay contracts are complete, append the V4 writer statements after all source-evidence statements in the same atomic batch. Keep guest orders held/excluded until a separately approved guest-absence contract exists.

No tests were executed; no migration was applied; no V4 writer integration, promotion, or financial posting was performed.


## 2026-11-26 — Route preflight evidence capture added

The pending-vault fulfillment path now snapshots the complete read-only V3 horizontal route preflight for authenticated-customer orders into `fulfillmentEvidence.referralV3RoutePreflight`. This is a non-authoritative optional capture for future V4 parsing: errors yield null, do not fabricate evidence, and do not alter current order fulfillment behavior. The route preflight includes ordered hop identities and predecessor links plus the accepted-order route/event proof.

Next, implement the vault-bound evidence adapter that joins this immutable preflight to the exact route-vault fulfilled-evidence row and fulfilled event inserted by the same atomic batch. Replay must independently verify the exact row identities, event transition/count, session, intent, terminal hop, and digest. Do not relabel accepted preflight as fulfilled-order evidence. Guest orders remain excluded; V4 writer remains unwired. The source-contract test was updated but not executed.


## 2026-11-26 — Fulfilled route row identities bound to vault payload

The pending-vault path now allocates `routeFulfilledEvidenceId` and `routeFulfilledEventId` before payload serialization, includes both in the hashed immutable evidence envelope, and reuses those exact IDs in the route-vault evidence and terminal-event statements in the same atomic batch. This is a necessary identity-binding prerequisite, not proof that the statements committed.

Next: implement exact replay queries for those IDs and their order/vault/journey/terminal-hop/path-digest and event-transition bindings; then build the V4 authenticated-order evidence parser and append the V4 pending statements only after all source evidence rows in the same batch. Keep guest orders excluded and tests paused.

## 2026-11-26 — V4 evidence adapter and atomic pending persistence

The closed-gate pending-vault flow now creates the V4 canonical order-evidence snapshot before hashing the vault payload. Registered-customer ancestry is retained as explicitly named accepted-preflight evidence bound to the immutable vault; guest orders use a separate authoritative null-customer proof and synthetic guest principal solely for self-reward exclusion. Horizontal merchant evidence is bound to the immutable route preflight, ordered hop/predecessor IDs, eligibility decision snapshots, and the exact fulfilled evidence/event IDs planned for the same batch.

V4 plan, normalized line, pending Budget Surplus mirror, and commit statements are appended to the same D1 batch after V2 destination commit and route evidence/session/event statements, before the terminal vault guard. The V4 commit's successful result is mandatory for fulfillment success. Replay verifies exact persisted route identities and hop material, recomputes V4 evidence/plan digests, reconciles source pools to V2 plan lines, and checks all V4 normalized line and surplus totals.

Remaining gates:
1. Authored source-contract tests are not executed; the owner pause remains in force.
2. Migration 0285 is not applied. The atomic path cannot be treated as deployable until the migration is applied through the approved release process.
3. TAHAWY V4 remains excluded until its own immutable pending-vault source-pool snapshot and digest are designed.
4. No reserve promotion, allocation, payout, settlement, or live financial posting is implemented by this change.

CI note for head 19fd14da7eedfc5f523305ce2afd3f24525738e4: GitHub reports the CircleCI verify context as success. This workflow was triggered automatically by the branch pushes; no test or CI command was manually started from this session. The automatic run means the earlier test-pause intention was not fully preserved at the workflow level. No migration was applied and no financial action was performed.
### 2026-11-26 — route evidence replay correction

A verified absence of a stockout route is now explicitly accepted only from the accepted-order preflight source; it is not represented as a fulfilled route session. For present routes, replay recomputes the path-snapshot SHA-256 and reconciles the exact intent, session, fulfilled event, and ordered hop material. Source-contract coverage was added; no tests were run.

The no-route proof is fail-closed: a verified-absent route must have no journey, intent, resolution policy, starting/terminal route, snapshot, hop, or journey-recipient material, and must originate from the accepted-order preflight query.


## 2026-11-26 — V4 route-proof hardening checkpoint

The V4 pending-persistence path now has three additional fail-closed protections: (1) verified-absent horizontal provenance is emitted with the exact accepted-order preflight source accepted by the V3 validator; (2) the route-preflight state and all intent/journey/terminal-hop/path identities must agree before the V4 payload is constructed; and (3) the fulfilled-route evidence INSERT repeats those expected identifiers and path bytes inside the same atomic D1 batch, closing the preflight-to-write mismatch window.

These changes are source-reviewed and recorded with static contract assertions only. The tests have not been executed under the active pause. CircleCI's green status on earlier heads did not mean the automated test suite ran; the branch-specific config skips tests, local D1 rehearsals, and runtime tests. The current latest-head CI result must be checked independently. Migration 0285 remains unapplied, and no live financial action is authorized.

**Next priority:** continue source-level reconciliation of migration 0285, V4 writer statements, and fulfilled-order replay SQL. After the runtime corrections are complete, request authorization for the comprehensive test pass and populated disposable D1 acceptance before any migration or release step.



## 2026-11-26 — Owner-approved partial order cancellation (customer and merchant)

**Decision:** Partial cancellation is available to both the customer and the merchant, under actor-specific authorization and lifecycle controls. This supersedes any narrower assumption that only the merchant may reduce an order quantity. Approval is for the capability and its guardrails; it does not authorize implementation shortcuts, migration application, financial posting, or deployment.

### Immutable source and adjustment model

1. The original order row and its original commercial/commission snapshots remain immutable audit facts. Do not update the original `orders.quantity`, unit price, total, commission basis, payer split, currency definition, or commission snapshot to represent a partial cancellation.
2. Represent each accepted partial cancellation as a separate append-only adjustment record bound to the order, product, merchant, customer, actor, actor role, requested quantity, accepted quantity, reason, state, timestamp, and an idempotency identity. Persist a digest or equivalent immutable evidence binding for the request and decision.
3. Maintain an authoritative derived remaining quantity from the original quantity less all committed cancellation quantities. Enforce that every adjustment is positive, the cumulative cancelled quantity never exceeds the original quantity, and concurrent requests cannot over-cancel.
4. A request and a committed cancellation are distinct states. Customer requests must not silently mutate stock or financial records before the applicable order-state and merchant/fulfillment rules authorize acceptance. Merchant-initiated cancellation must be authorized against the merchant that owns the order. A request may be accepted, rejected, or expire according to the state machine; every decision is auditable.
5. Initial scope is pre-fulfillment only. Do not permit partial cancellation after fulfillment, terminal cancellation, or financial promotion/settlement. Returned goods, refunds after fulfillment, and post-settlement reversals require a separate return/refund design and are out of scope for this approval.

### Atomic effects and financial conservation

- The accepted adjustment, stock restoration for exactly the accepted quantity, order-event evidence, route/journey consequences, and pending commission adjustment must commit atomically and idempotently. A failed guard or failed write must abort the entire batch.
- Repeated delivery of the same request/decision must return its prior outcome without a second stock increment, commission change, route transition, or audit record. Distinct concurrent requests must serialize or fail closed against the same remaining-quantity balance.
- Commission is computed from the original immutable line snapshot and the approved remaining quantity using the existing quantity-revision arithmetic. The cancelled commission is the exact difference between original commission and remaining commission; do not independently round the cancelled quantity. Buyer/seller payer shares must reconcile to the cancelled total and the remaining total.
- Existing pending-vault, destination-plan, referral V4, TAHAWY, and canonical-ledger records are immutable evidence. Do not edit or delete them to simulate a partial release. The implementation must first define append-only adjustment/reversal/hold records and prove how the reduced pending entitlement is represented without violating the canonical source guards. Until that contract exists, orders whose commission has already entered a pending vault are not eligible for partial cancellation; fail closed and leave them for an explicitly designed compensation path.
- Horizontal route eligibility and entitlement history must not be silently reset by cancellation. Stock restoration alone is not a verified restock event. Any new route/session consequence must preserve the existing route cap, merchant eligibility, executor exclusion, and restock evidence rules.

### Authorization and state controls

- Customer: may submit a partial-cancellation request only for their own order, with server-derived customer identity; may not choose another merchant, alter accepted quantity, or directly write inventory/commission state.
- Merchant: may initiate a partial cancellation only for an order owned by that merchant and only for the quantity it cannot fulfill; may not act on another merchant's order or override a terminal/fulfilled state.
- The server derives order ownership, role, original and remaining quantities, order status, commission state, product identity, and stock effects. Client-supplied amounts, remaining quantity, actor role, or financial values are never authoritative.
- **Owner clarification (2026-11-26): customer partial-cancellation requests execute automatically without merchant approval** in both `pending` and `accepted` states, provided fulfillment has not started and every financial/inventory guard passes. The server validates the authenticated customer owns the order, derives the current remaining quantity, and atomically records the request and its accepted decision with the adjustment. A merchant does not have a veto or manual-approval step for this customer action. Merchant-initiated partial cancellation remains an immediate merchant action on that merchant's own order. The operation is not available after fulfillment or in terminal states. If any guard fails (including an existing pending-vault entitlement, stale remaining quantity, insufficient restorable stock constraints, or idempotency conflict), the operation fails closed without changing stock or accounting. No client-provided status or remaining quantity is trusted.
- The adjustment must be strictly less than the currently remaining quantity; requests that would cancel the entire remainder must use the separately guarded full-cancellation flow until a customer full-cancellation policy is explicitly approved. When a successful partial adjustment leaves a positive remainder, preserve the existing `pending` or `accepted` order status. Expiry applies only to uncommitted/retryable request records; automatic acceptance and its stock/accounting effects occur in one atomic operation, so there is no merchant-approval queue.

### Required implementation sequence and acceptance evidence

1. Inventory all order creation, customer-order, merchant-order, cancellation, fulfillment, stock, route, pending-vault, and replay writers at one exact branch head.
2. Specify the adjustment schema, constraints, indexes, append-only triggers, idempotency key, concurrency guard, request/decision state machine, and exact atomic statement order. Confirm migration compatibility with the current schema and all existing immutable triggers.
3. Specify how a pre-vault commission snapshot is revised and how an order already carrying a pending vault is rejected safely. Do not invent a mutable canonical-ledger update.
4. Implement server-side customer request and merchant action contracts; keep UI changes downstream of API/schema acceptance.
5. Add source-contract and SQLite migration/transaction tests for authorization, partial and repeated cancellation, cumulative over-cancel, concurrent requests, failed-batch rollback, exact stock restoration, route evidence, commission rounding conservation, payer-share conservation, replay, and forbidden fulfilled/vaulted cases.
6. Keep tests paused under the owner's existing instruction. Mark tests as authored but not executed; do not start CI/reruns. Do not claim runtime acceptance until a separately authorized comprehensive test pass and disposable D1/Worker verification are completed.

**Status:** OWNER-APPROVED requirement; architecture contract recorded; implementation NOT STARTED; tests NOT RUN; migration NOT APPLIED; no production data or financial records changed.


### 2026-11-26 — Owner clarification: automatic customer partial cancellation

Customer-initiated partial cancellation is system-executed automatically, with no merchant approval, for an authenticated customer's own order in either `pending` or `accepted` status while fulfillment has not started. The request and accepted adjustment are committed together with stock restoration, event/route evidence and the allowed commission effect in one atomic idempotent operation. The same financial fail-closed rules continue to apply: an order already represented in the pending commission vault is not eligible until an append-only vaulted-entitlement adjustment contract exists. The request cannot cancel the entire remaining quantity; full cancellation remains on its separately guarded flow. A successful partial cancellation preserves `pending` or `accepted` status while positive quantity remains. Merchant-initiated partial cancellation is also immediate, but only for an order owned by that merchant. No approval queue or merchant veto is introduced.


### 2026-11-26 — Partial-cancellation implementation checkpoint

The automatic pre-fulfillment path has now been started on this branch:

- Added migration 0295 with an append-only, sequence-bound quantity-adjustment ledger, actor/ownership guards, idempotency uniqueness, exact original/remaining/incremental commission conservation, and a linked order event.
- Added one server-side command for customer and merchant actors. The actor and ownership are derived from the authenticated session; the operation atomically records the adjustment, restores only the accepted quantity to stock, and records the event.
- Added customer and merchant UI controls and remaining-quantity/remaining-financial read models.
- Updated fulfillment to derive the remaining line from immutable adjustment rows and recalculate the active payer snapshot without rewriting the original order. Updated pending-vault creation, fulfillment transition and terminal guard to bind the held commission to the remaining line. Replay now checks the adjustment evidence digest and ordered adjustment identities.
- Added focused source-contract tests and extended the commission snapshot arithmetic tests. **Tests have not been run.**

**Current status:** implementation is IN PROGRESS, not complete; migration 0295 is authored but NOT APPLIED; tests are authored but NOT RUN; no local runtime, D1 acceptance, or CI result is claimed. Remaining work is a full source-level review of every fulfillment/vault guard and migration dependency, test fixture/SQLite contract completion, and UI/API reconciliation. Keep the test pause in force. Do not apply the migration, run tests/CI, merge, deploy, or perform financial operations without separate authorization.
