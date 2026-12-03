# SWENETR — Architecture Governance and Dependency-Ordered Priority

## Exact branch reconciliation refresh — 2026-12-03 (latest measured heads)

This checkpoint supersedes older branch-count and exact-head status statements below wherever they differ. Historical checkpoints remain preserved as historical evidence.

- **PR #202 head:** `692277d09a75bcc8a669076e42c0c76177bec929`; exact-head CircleCI `ci/circleci: verify = SUCCESS`. GitHub Actions pull-request runs for this SHA: none recorded.
- **PR #218 head:** `e4d54bda7599991fc13d16f999d531e3347c2d1d`; exact-head CircleCI `ci/circleci: verify = SUCCESS`. GitHub Actions pull-request runs for this SHA: none recorded.
- Both PRs remain open and Draft; neither is merged. PR #218 targets PR #202's branch, so #218 remains the dependent integration path rather than a new branch.
- **Exact ancestry comparison:** common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; direct comparison is `diverged`, with #218 **649 commits ahead / 118 behind** #202. Current PR changed-file sets: #202 = 157, #218 = 139, **81 shared paths**, 76 #202-only and 58 #218-only. Of the shared paths, 71 PR patch payloads differ; patch difference alone is not proof of a semantic conflict.
- **Shared migration parity:** `migrations/0133_versioned_commission_rate_rebuild.sql` is byte-identical across both branches (blob SHA `a96c1be217e733c445bb4d86b31ef5ef4839df69`). `migrations/0316_closed_commission_gate_uses_zero_basis_sentinel.sql` is also byte-identical (blob SHA `59656c0301eaf8559ac6cd388bd8ed4ff6cae497`). Earlier parity review also found migration 0161 identical.
- **Current implementation winner for overlapping commission source:** retain #218's central `snapshotCommissionOrderPayers` boundary in `commission-engine.ts` and its use from order placement/fulfillment. #202 still composes the order-line and TAHAWY payer snapshots through separate helper calls. Do not replace #218's central engine with that split path or introduce a second active calculation route.
- **Order-fulfillment overlap:** retain #218's unified commission-engine import and V4 pending currency/TAHAWY planning. The guest-account rejection is ordered before the closed-gate snapshot activation check so a guest cannot enter an activation path that requires a verified customer principal. This source correction is on #218 head `e4d54bda7599991fc13d16f999d531e3347c2d1d`.
- **Policy authority:** retain #218's current canonical baseline Sections 13–14 and the dedicated `SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md`. The #202 copy of the baseline omits those current integration/acceptance sections and contains older implementation checkpoints; do not overwrite the current #218 policy document with that older copy.
- **Test-fixture asymmetry requiring bounded review:** #202's `tests/helpers/apply-test-migration.ts` includes an opt-in exact TAHAWY snapshot fixture adapter using the production snapshot constructor and SHA-256. #218's helper instead installs current V5 order/allocation/settlement fixture guards, including policy snapshots. These helpers serve different fixture contracts; do not transplant either file wholesale. Confirm whether any #218 tests need the exact adapter before porting only a narrowly scoped helper.
- **Mergeability:** GitHub currently reports #218 as not mergeable. Do not force-push, rebase, merge, retarget, create a branch or copy the entire #202 tree as a shortcut. Continue resolving source/test/documentation differences individually on the existing branches.
- **Acceptance boundary:** the two exact heads above have CircleCI success only. No GitHub Actions pull-request run is recorded for either SHA; no new Termux full-suite exit 0 or hosted D1 acceptance is established by this refresh. Tests remain separate evidence gates; do not infer their execution from the CircleCI status alone.
- Commission launch gate remains OFF. No production/shared D1 migration, collection, funded posting/promotion, reserve release, settlement, payout, deployment or public release occurred or is authorized.


## Exact #202/#218 reconciliation checkpoint — 2026-12-03 (current)

This entry supersedes all earlier branch-count, changed-path-count and exact-head CI statements below wherever they conflict. Older checkpoints remain immutable historical evidence.

- **PR #218 exact head measured:** `f3238380f3117b8ff3ea88736ba993231a0530b3`. Exact-head CircleCI `ci/circleci: verify` = **PENDING** at the latest query. Its predecessor `97cce1546e55dee34bc6be90aa01e03a64df8a4b` had CircleCI **SUCCESS**. GitHub Actions push and pull_request runs for the current head: **none recorded**.
- **PR #202 exact comparison head:** `80e66d99168ba4454358180138f9ec7d76a92dbf`. Exact-head CircleCI = **FAILURE**. GitHub Actions push and pull_request runs: **none recorded**.
- **PR state:** #218 and #202 both remain **open / Draft** and neither is merged.
- **Branch ancestry:** common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; direct comparison remains **diverged**, #218 is **637 commits ahead / 82 behind** #202. From the common ancestor, #218 changes **136 paths / 637 commits**, while #202 changes **77 paths / 82 commits**. Changed-path comparison: **47 shared, 30 #202-only (28 documents + 2 non-documentation files), 89 #218-only**. No merge, rebase, force-push or branch creation occurred.
- **#202-only source review:** migration 0161 remains byte-identical (blob SHA `da151c336da2c73257601e59f6cc3ad6244e6b13`). The broader #202 horizontal verified-absence source remains unported because it conflicts with #218 migration 0313's accepted-order preflight source guard. The #202 cash Budget Surplus fixture's extra columns are unused; pending surplus is in its separate pending ledger. Both non-documentation differences remain source-level reviewed; neither is transplanted as-is.
- **Policy-document reconciliation:** five former #202-only documents were reconciled into #218 (currency precision contract and registry plan, horizontal eligibility, merchant-listed pricing, and V4 pending persistence). 28 unique #202 documents remain individually pinned and classified in the Knowledge Base Index.
- **Agent approval security correction:** 0326 is intermediate; 0327 restores one correlated owner/human pre-insert proof. Migration 0328 binds each approval to an exact `effect_id`: new owner/human insert proofs require it, both AFTER INSERT transitions update only that effect, and a partial unique index prevents duplicate approval per effect while permitting equal digests on distinct effects. A dedicated immutability trigger protects the new identity column. Additional guards validate exact or unambiguous legacy identity on authorized/executing and final `committed` transitions; commit after execution does not require the original approval to remain unexpired, but does require exact/unambiguous identity and independent outcome evidence. Owner/human writes, retries, revocation, authorized reads and execution recovery compare the exact effect ID.
- **No-approval sibling isolation:** migration 0328 and `authorize-no-approval-agent-effect.server.ts` scope approval exclusion to the exact `effect_id`. A modern approval for a different effect with the same digest no longer blocks the independent no-approval path; an unbound historical NULL-effect-ID approval with that digest remains a conservative blocker because its target cannot be proven.
- **Regression source:** `tests/agent-persistent-task-runtime-schema.test.ts` reproduces the 0326 cross-row flaw, verifies 0328 rejects the mismatched target, verifies a valid same-digest approval changes only its exact effect, and asserts transition/index/immutability/finalization/no-approval guards. `tests/agent-control-plane-api-contract.test.ts` asserts exact effect IDs in API writes/retries and the no-approval sibling-isolation boundary. These tests are authored, not executed.
- **Execution boundary:** project execution register keeps tests paused. No Bun test, local D1 migration chain, GitHub Actions rerun, hosted D1 or Android Termux run was started for this correction. CircleCI status at each exact SHA is not proof that the paused test suite or D1 acceptance ran.
- **Financial/release boundary:** the commission gate remains default OFF; no production migration, financial activation, collection, funded posting/promotion, reserve release, settlement, payout, deployment or public release occurred or is authorized.


## GitHub Actions target-branch trigger correction — 2026-12-03

This update supersedes the preceding CI checkpoint for the workflow configuration.

- The verify workflow already triggered on pushes to the active #218 head branch and its FNF/FNF React/Quanta, D1, rollback, backup/restore, Worker, transport, currency, security and production-build steps were selected by the branch conditions. However, the `pull_request.branches` base-target allowlist omitted the #218 branch itself. Downstream PRs stacked on #218 therefore lacked the required target-branch trigger.
- Added `feat/issue-217-v4-pending-promotion-20261128` to the existing `pull_request.branches` allowlist in `.github/workflows/verify.yml`. No new branch was created. Commit: `0f6e235a7d270298913acb5b57aa259ac737335e`.
- On that exact commit, CircleCI `ci/circleci: verify` = **SUCCESS**. GitHub Actions push run `46996820168` was created and is currently **IN_PROGRESS**. Job `verify`: setup, checkout and Bun setup/version confirmation passed; dependency installation is in progress; UI/adaptation/lint/typecheck/full test suites/D1 and downstream gates are still pending. No completion result is claimed. GitHub Actions `pull_request` runs for the commit: none (the run is a push event).
- Current direct #202/#218 comparison: #218 **562 ahead / 82 behind**, common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; branch histories remain diverged. Exact #202 head `80e66d99168ba4454358180138f9ec7d76a92dbf` CircleCI = **FAILURE**.
- No merge/rebase, production migration, commission-gate opening, collection, funded posting/promotion, reserve release, settlement, payout or deployment occurred or is authorized.

## Overlap audit and ancestry regression preservation — 2026-12-03

This latest checkpoint supersedes earlier exact-head and direct-ahead counts below.

- **#218 exact head:** 36666c53da1c52272dcae432312c9ae0152361ae; CircleCI ci/circleci: verify = **SUCCESS**. GitHub Actions pull_request runs: **none recorded**. #202 exact head 80e66d99168ba4454358180138f9ec7d76a92dbf remains CircleCI **FAILURE**.
- **Current direct relation:** common ancestor d0523937c935a9f14a1bd2f37ce3802e17a5cd91; direct compare remains diverged, #218 **557 ahead / 82 behind** #202. Changed-path comparison from common ancestor remains **42 overlap, 35 #202-only (33 docs + 2 non-docs), 80 #218-only**. Do not merge/rebase/force-push.
- **#202-only code/test reconciliation:** migration 0161 is byte-identical across branches. #202's broader V3 verified_absent evidence-source acceptance was not ported because it conflicts with #218 migration 0313's strict accepted_order_preflight source guard. #202's extra legacy budget_surplus_entries fixture columns were not ported because current test assertions only require an empty legacy cash ledger; pending surplus uses its dedicated pending subledger.
- **Overlapping test coverage:** source/test title audit found nearly all #202/#218 overlapping test suites retain equivalent named coverage. Important expected policy differences remain intentionally versioned: #218 preserves the historical V3 sole-available-path transfer test and adds a V1 default-distribution test for pre-V2 allocations; #202's V3 test changes that historical behavior to Budget Surplus and is not transplanted into an immutable V3 version. #218's commission split test now explicitly checks 50/20/20/10 components with independent vertical and horizontal amounts.
- **Restored missing V4 ancestry regression:** #202 had an explicit commerce-security.test.ts source-contract test proving that fulfillment passes order-bound merchant and customer role ancestry to V4 evidence and the minor-unit pending plan. The equivalent helper and wiring already exist on #218, but the direct regression assertion had been lost. Restored the test into the existing #218 tests/commerce-security.test.ts; it asserts merchant/customer loadVerifiedReferralV3RoleAncestry calls, both V4 vertical recipient sets, horizontal merchant recipients, plan construction and same-batch guard boundary. Commit 36666c53da1c52272dcae432312c9ae0152361ae; the file now has 58 source-contract tests.
- **Shared implementation winner:** retain #218's expanded migration 0133 trigger detach/restore implementation, current zero-sentinel/V1 fulfillment path, exact TAHAWY snapshot flow, V4 pending persistence, stronger test migration helper and adaptation checks. #218's workflow explicitly includes its branch and selects its full downstream package/D1 steps.
- **Remaining acceptance limits:** exact CircleCI success does not establish GitHub Actions local-D1 smoke, hosted D1, Android Termux, concurrent rollback under a live D1 runtime, funded journal posting, promotion, settlement or payout. Issue #215 has no accepted runner result. Both PRs remain separate.
- No branch, PR, merge, rebase, production migration, gate activation, financial movement or deployment was created or performed.

## Exact partial-cancellation reconciliation and CI checkpoint — 2026-12-03

This is the latest exact-head and cancellation-contract correction; it supersedes the immediately older branch/status and cancellation notes below where they conflict.

- **Latest #218 exact head:** `adae33e11fcbff1b85dcc0b471549dbb7bdf42f9`; CircleCI `ci/circleci: verify` = **SUCCESS**. GitHub Actions `pull_request` runs = **none recorded**. #202 exact head remains `80e66d99168ba4454358180138f9ec7d76a92dbf`, CircleCI **FAILURE**.
- **Divergence:** common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; direct compare remains diverged, #218 **549 ahead / 82 behind** #202. Changed-path comparison from the common ancestor: **42 shared, 35 #202-only (33 documents + 2 non-documentation files), 79 #218-only**. No merge, rebase or force-push.
- **Partial-cancellation defect corrected:** application source previously accepted a mixed snapshotless state (NULL commission basis with V1 referral snapshots) that migration 0316 rejects. The API now accepts only the two database-defined states: (1) current zero-basis sentinel + V1 tree/distribution; (2) known pre-0316 NULL-basis + NULL tree/distribution legacy snapshot. Other combinations fail closed before the D1 batch.
- **Role and transaction boundary:** customer and merchant controls remain distinct and role-scoped from the authenticated server session; customer action is immediate without merchant approval, merchant action remains bound to its own order. Only pending/accepted pre-fulfillment orders qualify; partial quantity must leave at least one item. Same-key replay is actor/order/quantity/reason bound and cannot restore stock twice. Adjustment row, stock restoration and actor-bound event are one atomic batch with rollback sentinels. Original order/price/quantity/commission/TAHAWY snapshots are not updated.
- **Exact commission preservation:** the API reconstructs and hash-verifies the original TAHAWY payer snapshot, derives remaining/cancelled amounts from the immutable unit price and quantities, enforces equal buyer/seller deltas and exact original = remaining + cancelled conservation. Migration guards keep adjustments append-only and reject adjustment when a pending vault or posted allocation already exists. Full cancellation remains a separate command.
- **Regression coverage:** `tests/partial-order-cancellation.test.ts` now asserts both sentinel shapes, original exact TAHAWY snapshot/hash validation, equal per-payer deltas, conservation and immutable adjustment hash fields. This file is a source-contract test; CircleCI success is the current configured check evidence. Hosted D1, real concurrent batch behavior and Termux remain separately unverified.
- **Changes:** API correction `2d831b76b6cee595b928f9af7ec5b26e24571924`; test assertions `2e106ec84867ae53e51a3a54163b8012d40c0f75`; traceability update `adae33e11fcbff1b85dcc0b471549dbb7bdf42f9`.
- No new branch, PR merge/rebase, live database migration, gate activation, collection, funded posting, payout, deployment or public release occurred or is authorized.

## Exact-head and V4 source acceptance refresh — 2026-12-03

This is the latest source/status snapshot and supersedes the immediately previous reconciliation checkpoint for exact head and commit counts.

- **#218 latest exact head reviewed:** `0c9fae0cfd240772549c8f42168d13ffe3fbb9f0`; CircleCI `ci/circleci: verify` = **PENDING**; GitHub Actions `pull_request` runs = **none recorded**. Predecessor results do not transfer to this head.
- **#202 exact head:** `80e66d99168ba4454358180138f9ec7d76a92dbf`; CircleCI = **FAILURE**.
- **Current divergence:** direct compare remains `diverged`, #218 is **545 ahead / 82 behind** #202, common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`. Changed-path comparison from that ancestor remains **42 shared, 35 #202-only (33 docs + 2 non-docs), and 79 #218-only**. No rebase, merge or force-push.
- **Knowledge Base index:** all 33 remaining #202-only documents are pinned to the immutable #202 SHA with an explicit current disposition. `COMMISSION-PENDING-VAULT-DESIGN-20261124.md` is on #218 and is not counted as #202-only. The previous index checkpoint was corrected to the 42/35/79 path counts.
- **V4 pending persistence:** source confirms the currency-minor and exact TAHAWY V4 plans are both built from the immutable pending-vault source and appended to the same atomic fulfillment batch. Both share canonical referral evidence material/digest and both commit markers are required. Migration 0308 independently binds TAHAWY plan/lines/surplus to the canonical pending TAHAWY ledger and currency V4 plan commit. The populated-SQLite test explicitly proves rollback when the final TAHAWY commit is missing, shared evidence equality, duplicate replay rejection in both domains, exact large TAHAWY amounts and immutable rows. This is test source coverage; latest CircleCI is still pending and hosted D1 remains unverified.
- **Evidence-rule naming:** `referral-channel-v3-sole-available-mechanism-transfer` remains the immutable evidence-schema/provenance version. The validator source explicitly states it does not authorize cross-mechanism transfers; V4 planner outputs remain independent vertical/horizontal pools.
- **Association:** current loader and SQL regression assertions require active Association membership, verified canonical identity, active non-deleted in-stock listing, three fulfilled exact-product sales, seller exclusion and merchant deduplication. Tests are authored, not yet accepted on latest pending CI.
- **Migration 0161 parity:** entire file blob is identical on #202 and #218 (SHA `da151c336da2c73257601e59f6cc3ad6244e6b13`).
- No new branch, merge/rebase, production migration, gate activation, collection, funded posting, reserve release, settlement, payout, deployment or public release occurred or is authorized.

## Current reconciliation checkpoint — 2026-12-03

This is the newest reconciliation/status entry and supersedes earlier branch counts, implementation-state summaries and exact-head checkpoints below wherever they conflict.

- **Latest #218 head checked:** `6d3f0e19770f2b79921b9d32030071b057b2e1af`. CircleCI `ci/circleci: verify` = **PENDING** at the exact-head query. GitHub Actions `pull_request` runs: **none recorded**. Its predecessor `242d4974cf8994c4e50550ffec890e065913aaa9` passed CircleCI; do not reuse that result for the newer head.
- **PR #202:** exact head `80e66d99168ba4454358180138f9ec7d76a92dbf`; CircleCI **FAILURE**. GitHub Actions `pull_request` runs: none recorded.
- **Current direct divergence:** common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; #218 is **542 commits ahead / 82 behind** #202. Changed paths from that ancestor: **42 overlap, 35 #202-only (33 documents and 2 non-documentation files), 79 #218-only**. The direct comparison is still `diverged`; no merge/rebase/force-push has been performed.
- **PR #202-only document preservation:** the Knowledge Base index now records all 33 #202-only documents at immutable source revision `80e66d99168ba4454358180138f9ec7d76a92dbf`, with disposition against the current #218 architecture. The current in-branch copy of `COMMISSION-PENDING-VAULT-DESIGN-20261124.md` is not incorrectly counted as #202-only. The index has no relative links to the missing #202-only architecture files.
- **Migration 0161:** the entire #218 blob now matches the #202 file exactly (blob SHA `da151c336da2c73257601e59f6cc3ad6244e6b13)); the stale V2 header correction is therefore complete without changing executable SQL or retaining a source-file divergence.
- **Referral evidence validator:** #202's broader `verified_absent` source was not transplanted because it conflicts with #218 migration 0313, which requires `accepted_order_preflight` as the absence source. Keep the strict source/database contract until a forward migration and paired source/SQL tests justify a new source.
- **Association eligibility reconciliation:** the current loader `association-fulfillment-candidate-loader.ts` enforces active Association membership, exact verified canonical identity and timestamp, active/non-deleted/in-stock listing, at least three fulfilled exact-canonical-product sales, seller exclusion and one row per merchant. The test `association-fulfillment-candidate-loader.test.ts` now asserts those SQL predicates. This is authored regression coverage; the latest exact-head CI is still pending.
- **V4 pending persistence reconciliation:** `commission-pending-referral-v4-writer.ts` builds both currency-minor and exact TAHAWY pending plans. `order-fulfillment.functions.ts` includes both in the same atomic fulfillment/vault batch, binds them to one canonical evidence JSON/SHA-256, and requires both V4 commit markers. Migration 0308 and populated-SQLite test `referral-v4-tahawy-pending-persistence.sqlite.test.ts` cover the pending persistence boundary. This is not funded posting, canonical-journal promotion, reserve release, settlement or payout; hosted D1/Termux acceptance remains open.
- **Current source/policy docs refreshed:** canonical policy and traceability now state the exact TAHAWY payer source, Association candidate predicates, Budget Surplus correction authority and integrated V4 pending persistence. Master Plan and Commission Pending Vault design were corrected so dated Nov-24/25 statements do not imply that V4 pending persistence is still missing.
- **No release/finance authority:** no new branch, merge, rebase, production migration, gate activation, collection, funded posting, reserve release, settlement, payout, deployment or public release occurred or is authorized.

## #202-only non-documentation path reconciliation — 2026-12-03

This correction replaces the earlier summary that classified all three #202-only non-documentation changes as comment/fixture-only.

- **Migration 0161:** #218 carried a stale header claiming current order writers snapshot V2, while the inspected order writer uses `REGISTRATION_TREE_RULE_V1` and fulfillment/replay checks the V1 snapshot. Corrected the #218 migration comments to match #202's V1 statement. Verified that the complete SQL body from the first `ALTER TABLE orders` onward is byte-identical to #202's migration; no executable SQL changed. Latest comment correction commit: `f756c329e41b1cb1e7fc84829f02b3b4db3cc456`.
- **Referral evidence validator:** #202 changes `src/lib/commerce/referral-v3-order-evidence.ts` to additionally accept `stockout_route_chain_sessions.order_bound_fulfillment_evidence` as a source for `horizontal_merchant.state=verified_absent`. Do **not** transplant this as-is: #218 migration `0313_referral_v3_horizontal_absence_source_guard.sql` explicitly requires `stockout_route_order_intents.accepted_order_preflight` for verified absence, while `order_bound_fulfillment_evidence` is the source for verified presence. #218's atomic-ordering and fulfillment/settlement tests use the accepted-preflight absence source. The #202 validator-only broadening would permit an application snapshot that the #218 SQL guard rejects. Retain the stricter #218 contract unless a separately justified forward migration and paired positive/negative source+database tests are designed.
- **Destination snapshot migration test fixture:** #202 expands the fixture's legacy `budget_surplus_entries` table with unused columns; the test only asserts that this legacy cash ledger remains empty via `COUNT(*)`. #218's minimal id-only table is sufficient for this fixture and preserves the important distinction: new pending surplus rows belong to `commission_pending_budget_surplus_entries`, not the collected cash ledger. No fixture expansion was transplanted.
- These are source-level reconciliation decisions. No new path or branch was created; no PR was merged or rebased.

## Latest exact-head verification refresh — 2026-12-03


- Latest branch head after the current policy/design/plan/index documentation sequence: 0c65ef76fb02260cc2740f10ac3995222d464ebb. Exact-head CircleCI ci/circleci: verify = **PENDING** at this check; GitHub Actions pull_request runs = **none recorded**. Do not reuse the predecessor result as acceptance.
- The immediately preceding source/traceability head b77e8de7ab5631e02a8729d017019525e197934e reported CircleCI **SUCCESS**. Subsequent documentation commits changed the canonical policy, commission design, entitlement core, plan, traceability, Master Plan and Knowledge Base Index, so the current exact head needs its own check.
- PR #202 comparison head 80e66d99168ba4454358180138f9ec7d76a92dbf continues to report CircleCI **FAILURE** at its exact head. GitHub Actions pull_request runs for that SHA: none recorded.
- Latest documentation commits after the previous governance checkpoint: commission engine plan 9fbb33ad9ee805b91ae3f75319f533fd41f55320; traceability UI contract 8fa0756b88231bde2e9d2bb17888f379a32f6434; Master Plan 733897f68126fbe74ec4c8b608ca228fab92bd37; Knowledge Base Index 0c65ef76fb02260cc2740f10ac3995222d464ebb. They are documentation-only and do not change runtime source or migrations.

## Policy arithmetic and branch comparison correction — 2026-12-03

This later correction supersedes the earlier #202/#218 divergence counts and payer-projection interpretation in the checkpoint below.

- **Current #218 branch head reviewed:** b77e8de7ab5631e02a8729d017019525e197934e. Exact-head CircleCI ci/circleci: verify = **SUCCESS**. GitHub Actions pull_request runs for this exact SHA: **none recorded**. This status is for the documentation/source-reconciliation head only; it does not establish hosted D1 or Termux acceptance.
- **Current #202 comparison head:** 80e66d99168ba4454358180138f9ec7d76a92dbf; exact-head CircleCI = **FAILURE**; GitHub Actions pull_request runs: none recorded.
- **Fresh divergence comparison:** common ancestor d0523937c935a9f14a1bd2f37ce3802e17a5cd91; direct #218-vs-#202 comparison = **516 commits ahead / 82 behind** for #218. Comparing each line from the common ancestor yields 40 overlapping changed paths, 37 #202-only paths and 78 #218-only paths. This supersedes the earlier 27 / 50 / 76 path counts; it does not authorize rebase, merge or force-push.
- **Exact payer source audit:** commission-payer-tahawy.ts calculates each payer as gross minor units × 1,250,000 TAHAWY and total as gross × 2,500,000 TAHAWY, with zero canonical payer remainder. commission-engine.ts derives this snapshot from the same accepted line gross and checks equal-share conservation.
- **Response/read-model audit:** order.functions.ts::orderPayerResponseFields suppresses whole-minor payer/payable/net values when the exact TAHAWY snapshot is present and returns exact TAHAWY payables/net. customer-orders.functions.ts::withExactPayerPayables checks the equal payer shares and derives the same exact TAHAWY values. The integer-minor v5 fields produced by buyer-paid-commission-pricing.ts still exist in the persisted compatibility envelope; they must not become the source of a payer liability or new entitlement when the exact TAHAWY snapshot is present. commission-pending-vault-writer.ts stores both representations, while separately requiring and validating the exact TAHAWY payer snapshot. Remaining work is to verify every UI, merchant, read, audit and pending-ledger consumer preserves this separation; no end-to-end acceptance is inferred from this source audit.
- **Documentation corrections on #218:** canonical policy exact payer arithmetic 71a1baded0f3e98e52858e36d7f6e3afdebf132f; commission-engine design reconciliation ab81ece67e926ff0af61873471bffe9625d73439; entitlement-core reconciliation a05eee156497fd92b683b0288e59e022d10d4a75; traceability/source map b77e8de7ab5631e02a8729d017019525e197934e. These are documentation changes; no application source or migration was changed in this sequence.
- **Acceptance boundary:** keep #202 and #218 unmerged and unrebased. Continue the remaining path classification and exact consumer audit. No collection, funded promotion, reserve release, settlement, payout, production migration, deployment or public release is authorized or claimed.

## Exact integration and verification correction — 2026-12-03

This is the controlling exact-head correction for the #202/#218 reconciliation. It supersedes older branch, CI, and execution-state snapshots below wherever they conflict; older entries remain historical evidence.

- **PR #202:** open/Draft; head `80e66d99168ba4454358180138f9ec7d76a92dbf`; CircleCI `ci/circleci: verify` = **FAILURE**.
- **PR #218 exact-head refresh (2026-12-03):** head `15f3a9707a43dd0b4af8666c83777faf046b26da` now reports CircleCI `ci/circleci: verify` = **SUCCESS**. GitHub Actions `pull_request` runs for this exact SHA: **none recorded**. PR remains open/Draft and mergeable=false at the prior PR snapshot; do not interpret CircleCI success as D1 acceptance.
- **Migration 0326 source audit:** compared the complete original `0195_agent_approval_decision_transition.sql` guard with all six forward guards. Every original authorization predicate is represented: owner authority and approval expiry shape; exact pending effect/digest/policy/requester and mission requester exclusion; running task/current lease; live unreleased lease and claimed dispatch; active in-window workload and agent; exact active owner grant/capability; and exact allow-policy decision with its time bounds. The original unique index and AFTER INSERT effect-transition trigger are not dropped; the migration drops only the oversized BEFORE INSERT guard. Test setup applies 0326 after 0325 and asserts the six guard names, critical predicates, removal of the oversized trigger, and preservation of the transition trigger. This is a **source-level predicate audit plus configured CircleCI pass**, not a hosted D1 migration execution; D1 remains unverified.
- **PR #218:** open/Draft. The latest code/test-bearing head `bc72cc129c33a625cdc000933c9d8aa93b5628f8` had CircleCI `ci/circleci: verify` = **SUCCESS** and includes the zero-basis commission-gate correction, migration `0326_split_agent_approval_owner_authority_guards.sql`, and its regression-test wiring. The subsequent governance-only head `22e4df3d7a3a34337dcca75a5d80dd7458ac2ac9` was **PENDING** at the last exact-head check; this documentation update itself requires a fresh exact-head check. CircleCI does **not** prove the separate GitHub Actions local-D1 harness or hosted D1 compatibility.
- **Divergence:** common ancestor `d0523937c935a9f14a1bd2f37ce3802e17a5cd91`; #218 is 492 commits ahead and 82 behind #202. The actual post-ancestor comparison is 27 overlapping files, 50 #202-only files (47 documentation files and 3 non-documentation files), and 76 #218-only files.
- **Overlap decision:** retain #218's newer implementations in the reviewed core order, commission-engine, fulfillment, migration-0133, test migration helper, and adaptation-check files. Do not transplant #202's older overlapping implementations over them.
- **#202-only non-documentation files:** the registration-tree and referral-evidence changes are comment-only. The destination-snapshot migration test adds columns for `budget_surplus_entries`, while the #218 pending-plan path uses the distinct `commission_pending_budget_surplus_entries` table; no demonstrated dependency currently justifies transplanting that fixture change.
- **Commission gate storage:** migration 0316 makes `commission_basis_minor=0` the OFF/no-snapshot storage sentinel. Zero is not a commission basis, fee, merchant gross, or entitlement. Other commission snapshot fields remain NULL. `COMMISSION-LAUNCH-GATE.md` was corrected on this branch at commit `2fadcdd50c3d55e1eb1d4fe81bdd0780900c618a`; do not restore the older NULL-basis wording.
- **D1 failure evidence:** GitHub Actions run `46885379369` previously failed while applying migration 0195 because `trg_agent_approval_requires_live_owner_authority` exceeded the expression-tree depth. Migration 0326 now replaces that single large guard with six smaller independent guards, preserving the original owner/effect/task/mission/lease/dispatch/workload/grant/capability/policy checks; `tests/agent-persistent-task-runtime-schema.test.ts` applies the forward migration and asserts the guard set. No GitHub Actions pull-request run is recorded for the current #218 head, so the D1 harness result remains **unverified**.
- **Stacked PRs:** #233 and #236 still target the prior #218 head `431a5f911cab6f40cc9da361b0d0f9900cc744b3`; both remain open/Draft, currently report mergeable=false, and their exact heads report CircleCI FAILURE. Do not rebase or retarget them until the #218 integration head and D1 acceptance are reconciled.
- **Termux:** Issue #215 still has no accepted runner result for the current integration head. No full-suite Termux success is claimed.
- No branch was created. No PR was merged, no production migration or deployment was performed, and no collection, payout, settlement, reserve release, or financial activation is authorized.

- **Policy-document reconciliation — 2026-12-03:** restored the canonical current policy baseline on #218 and replaced its stale PR #169 implementation/status tail with the current #218 routing and exact acceptance boundaries; created the current policy-to-architecture traceability map; restored the historical policy archive register with an explicit authority banner; updated the Knowledge Base index and Master Plan to point to these controlling documents. Commits: baseline `ffe100188b088dbb3ab3eb37fa39952334115839`; traceability `c58360b18d27ba6e6a0deea216aab45922a8b306`; index `6f57bb98f081d77660b68de0296d96ad6dde10e7`; Master Plan `154bd51b4a151ba3fe21980e4f442aa75ada1361`; archive `4aeecc42b6b9cb7d3a0b9309900468c677cfb94d`.
- **Latest documentation-stack check:** exact head `4aeecc42b6b9cb7d3a0b9309900468c677cfb94d` CircleCI `ci/circleci: verify` = **PENDING**; GitHub Actions `pull_request` runs: **none recorded**. Do not describe the documentation stack as CI-accepted until the exact current head reports success.

- **Additional #202-only policy/design documents reconciled:** added explicit 2026-12-03 authority/status banners to `COMMISSION-ENGINE-UNIFICATION-DESIGN-20261126.md`, `COMMISSION-ENGINE-UNIFICATION-PLAN-20261126.md`, `SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md`, `COMMISSION-ENTITLEMENT-CORE.md`, `SWENETR-FINANCIAL-FLOW-AND-LEDGER-ARCHITECTURE-20261117.md`, and `REFERRAL-TREE-WEIGHTING-OWNER-DECISION.md`. Their historical details remain intact, but current policy and writes are controlled by the canonical baseline and 2026-12-03 traceability map. This is a documentation authority correction, not source behavior change.
- **Current docs-stack checkpoint:** latest recorded docs commit at this note's preparation was `7a7b5a51c815bf07beff1a948923798da80cc333`; no CircleCI status or GitHub Actions pull-request run was recorded at the exact-head query. Treat verification as **NOT YET RECORDED**, not pass or failure. The governance update itself will create a newer head and also needs its own exact-head status check.

- **Termux evidence preservation:** restored `TERMUX-ISSUE-200-INTEGRATED-ACCEPTANCE-REVIEW-20261127.md` from #202 onto #218 with an explicit historical-only banner and indexed it. It preserves the exact Issue #200 failure (1,667 passed / 360 failed on `d2c9534...`) without implying a later run. Issue #215 remains unverified.
- **Latest exact docs head before this governance edit:** `64e293994e06287538bf9cdeac8a3f3b18a0e5a9`; CircleCI `ci/circleci: verify` = **PENDING**; GitHub Actions `pull_request` runs: none recorded. Do not use predecessor CI results as evidence for this head.

**Next dependency order:** (1) retain #218 as the reviewed integration candidate; (2) obtain exact-head execution of the D1 migration harness for 0326 and verify the split approval guards under the D1-compatible runtime; (3) reconcile the 47 #202-only documents individually, updating stale contracts rather than copying them verbatim; (4) only then reconcile #233/#236 against the final #218 head. Keep #202 open until its unique evidence and all required changes are classified.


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
