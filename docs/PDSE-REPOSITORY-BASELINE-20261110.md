# PDSE Repository / Branch / Pull Request Baseline — 2026-11-10

**Purpose:** Initial evidence snapshot for PDSE-001. This is an inventory, not a merge recommendation.
**Repository:** ismaileltahawy2/SWENETR
**Snapshot date:** 2026-11-10
**Inventory branch:** docs/parallel-development-engine-20261110
**Coverage:** GitHub open-PR search returned 53 results; branch search returned 74 branch names across two pages (69 in first page, 1 in second). This document classifies the verified dependency chains and records the remaining inventory obligation. It does not claim a full file-level overlap analysis of all 53 PRs.

## Verified stacked PR chains

### Referral / stockout / settlement chain

| PR | Head branch | Base branch | State | Classification |
|---|---|---|---|---|
| #72 | feat/partial-reversal-on-referral-settlement-stack-20261104 | feat/automatic-referral-settlement-after-fulfillment-20261103 | Open, Draft, unmerged | Current top integration draft |
| #70 | feat/automatic-referral-settlement-after-fulfillment-20261103 | feat/commission-250bp-referral-writer-integration-20261103 | Open, Draft, unmerged | Parent of #72 |
| #69 | feat/commission-250bp-referral-writer-integration-20261103 | feat/referral-settlement-atomic-writer-20261103 | Open, Draft, unmerged | Parent of #70 |
| #68 | feat/referral-settlement-atomic-writer-20261103 | feat/transaction-referral-target-next-hop-20261103 | Open, Draft, unmerged | Parent of #69 |
| #66 | feat/transaction-referral-target-next-hop-20261103 | feat/referral-tree-path-contributions-prstack-20261102 | Open, Draft, unmerged | Parent of #68 |
| #65 | feat/referral-tree-path-contributions-prstack-20261102 | feat/stockout-route-chain-snapshots-prstack-20261101 | Open, Draft, unmerged | Parent of #66 |
| #64 | feat/stockout-route-chain-snapshots-prstack-20261101 | feat/referral-settlement-audit-ledger-20261031 | Open, Draft, unmerged | Parent of #65 |
| #60 | feat/referral-settlement-audit-ledger-20261031 | fix/referral-beneficiary-both-roles-20261030 | Open, Draft, unmerged | Parent of #64 |
| #56 | fix/referral-beneficiary-both-roles-20261030 | fix/referral-settlement-calendar-timestamp-20261029 | Open, Draft, unmerged | Parent of #60 |
| #57 | fix/referral-surplus-reason-guard-v2-20261030 | feat/referral-settlement-audit-ledger-20261031 | Open, Draft, unmerged | Side branch based on #60's head |

**Interpretation:** #72 → #70 → #69 → #68 → #66 → #65 → #64 → #60 → #56 is a stacked dependency chain, not nine independent tasks. #57 is a side branch based on the #60 head. Do not retarget, merge, close, or delete any of these without a separate explicit decision and complete diff/check review.

### Commission / account-role chain

| PR | Head branch | Base branch | State |
|---|---|---|---|
| #52 | feat/commission-order-runtime-20261030 | feat/commission-order-snapshots-20261030 | Open, Draft, unmerged |
| #51 | feat/commission-order-snapshots-20261030 | feat/commission-policy-2p5-auction-20261030 | Open, Draft, unmerged |
| #50 | feat/commission-policy-2p5-auction-20261030 | feat/account-active-role-runtime-sync-20261030 | Open, Draft, unmerged |
| #49 | feat/account-active-role-runtime-sync-20261030 | feat/multi-role-account-foundation-20261030 | Open, Draft, unmerged |
| #48 | feat/multi-role-account-foundation-20261030 | feat/scoped-permission-evaluator-core-20261030 | Open, Draft, unmerged |
| #47 | feat/scoped-permission-evaluator-core-20261030 | test/referral-canonical-timestamp-error-20261030 | Open, Draft, unmerged |

This is another stacked chain. It must be analyzed against the referral chain and current mainline before any consolidation.

### Other observed open PRs

The open-PR search also returned: #71, #45, #44, #42, #41, #40, #39, #38, #37, #36, #35, #31, #30, #29, #28, #27, #26, #25, #24, #23, #21, #20, #19, #18, #17, #15, #13, #12, #11, #10, #9, #8, #7, #5, and #4. The search returned 53 open PRs total. Individual base/head and changed-file overlap for these remaining PRs is **not yet reconciled**.

PR #71 is explicitly titled superseded by #72, but remains open/Draft/unmerged. It should remain untouched until its supersession and any unique content are verified.

## Branch inventory snapshot

The branch search returned the following 74 branch names:

```text
chore/clean-baseline-audit
chore/cleanup-baseline-audit
chore/enable-smarter-testing
chore/four-copy-merge-inventory
chore/unify-ci-from-main
ci/circleci-free-validation
ci/free-validation-workflow
diagnostic/cbe-worker-access-20261107
docs/ai-agent-foundation
docs/architecture-decisions-20261030
docs/commerce-ledger-unification-review
docs/commission-ledger-design
docs/parallel-development-engine-20261110
docs/reconcile-referral-route-evidence-20261029
feat/account-active-role-runtime-sync-20261030
feat/agent-governance-core
feat/automatic-referral-settlement-after-fulfillment-20261103
feat/commission-250bp-referral-writer-integration-20261103
feat/commission-order-runtime-20261030
feat/commission-order-snapshots-20261030
feat/commission-party-fees-20261030
feat/commission-policy-2p5-auction-20261030
feat/immutable-partial-ledger-reversals-20261103
feat/integrate-project-price-uplift
feat/merchant-association-pool
feat/multi-role-account-foundation-20261030
feat/partial-reversal-on-referral-settlement-stack-20261104
feat/primary-secondary-accounts
feat/project-price-uplift-calculation
feat/referral-settlement-atomic-writer-20261103
feat/referral-settlement-audit-ledger-20261031
feat/referral-settlement-writer-20261103
feat/referral-tree-path-contributions-prstack-20261102
feat/scoped-permission-evaluator-20261030
feat/scoped-permission-evaluator-core-20261030
feat/separate-commission-ledger-integration
feat/stockout-route-chain-snapshots-20261101-v2
feat/stockout-route-chain-snapshots-20261101
feat/stockout-route-chain-snapshots-prstack-20261101
feat/transaction-referral-target-next-hop-20261103
fix/adaptation-check-regex
fix/align-ledger-tests-with-current-guards
fix/arabic-product-validation-feedback
fix/association-tahawy-amount-validation-20261029
fix/auth-role-redirect-2026-10-19
fix/commission-order-ledger-consistency
fix/commission-reserve-terminal-states
fix/fulfillment-allocation-atomicity
fix/fulfillment-ledger-invariant
fix/minimum-product-price
fix/order-commission-lifecycle
fix/order-idempotency
fix/order-placement-snapshot-guard-minimal
fix/order-reject-soft-deleted-products
fix/p0-security-and-commerce
fix/product-owner-history-guard-minimal
fix/referral-beneficiary-both-roles-20261030
fix/referral-settlement-calendar-timestamp-20261029
fix/referral-settlement-canonical-timestamp-20261030
fix/referral-settlement-commit-timestamp-20261029
fix/referral-surplus-reason-guard-20261030
fix/referral-surplus-reason-guard-v2-20261030
hosting/cloudflare-adapter-test
hosting/cloudflare-staging-prep
main
security/login-ip-limit-base-sync
security/login-ip-limit-followup
test/chatgpt-write-access-20261026
test/order-cancellation-stock-restore
test/referral-canonical-timestamp-error-20261030
test/referral-settlement-preparing-immutability-20261029
test/referral-settlement-safe-integer-boundary-20261029
test/referral-settlement-timestamp-transition-20261029
fix/smarter-testing-junit-upload
```

Branch names alone do not prove active ownership or current divergence. Each branch still requires commit SHA, last update, associated PR, ahead/behind comparison, and unique-content analysis.

## Integration / CI snapshot

- The documentation branch's last recorded commit at this checkpoint is `a22f1b379b093eb2b8eee2b807f8c4e117875ad4`.
- At the time checked, `ci/circleci: verify` was **PENDING** for that commit. No successful CI result is claimed for the PDSE documentation branch.
- PR #72 was confirmed open/Draft/unmerged. Its earlier CI success applies only to its exact earlier head SHA, not to this documentation branch or newer commits.
- The repository still contains an explicit publication/readiness limitation in the README; this PDSE branch does not change deployment readiness.

## Immediate next reconciliation tasks

1. Fetch metadata for all remaining open PRs and capture exact head/base SHA, draft/state, mergeability, updated timestamp.
2. Group PRs into stacked chains, independent work, duplicate/superseded drafts, and stale branches.
3. Compare base...head for each branch; inspect changed-file overlaps and shared schema/API ownership.
4. Identify branches without an open PR and determine whether they contain unique work or stale duplicates.
5. Produce a conflict matrix and a recommended integration order; recommendation only, no branch mutation.
6. Only after this baseline, complete the domain-level source → writer → ledger → read-model → API/UI → tests dependency map.

## Safety boundary

This inventory does not authorize PR merge/closure/retargeting, branch deletion, production migration, financial writer changes, settlement, payout, reserve release, or deployment.


## Complete open-PR metadata reconciliation

All 53 open-PR search results were fetched individually for head/base branch metadata. The verified relationships are:

| PR | Head branch | Base branch |
|---|---|---|
| #72 | feat/partial-reversal-on-referral-settlement-stack-20261104 | feat/automatic-referral-settlement-after-fulfillment-20261103 |
| #71 | feat/immutable-partial-ledger-reversals-20261103 | feat/automatic-referral-settlement-after-fulfillment-20261103 |
| #70 | feat/automatic-referral-settlement-after-fulfillment-20261103 | feat/commission-250bp-referral-writer-integration-20261103 |
| #69 | feat/commission-250bp-referral-writer-integration-20261103 | feat/referral-settlement-atomic-writer-20261103 |
| #68 | feat/referral-settlement-atomic-writer-20261103 | feat/transaction-referral-target-next-hop-20261103 |
| #67 | feat/referral-settlement-writer-20261103 | feat/transaction-referral-target-next-hop-20261103 |
| #66 | feat/transaction-referral-target-next-hop-20261103 | feat/referral-tree-path-contributions-prstack-20261102 |
| #65 | feat/referral-tree-path-contributions-prstack-20261102 | feat/stockout-route-chain-snapshots-prstack-20261101 |
| #64 | feat/stockout-route-chain-snapshots-prstack-20261101 | feat/referral-settlement-audit-ledger-20261031 |
| #60 | feat/referral-settlement-audit-ledger-20261031 | fix/referral-beneficiary-both-roles-20261030 |
| #57 | fix/referral-surplus-reason-guard-v2-20261030 | feat/referral-settlement-audit-ledger-20261031 |
| #56 | fix/referral-beneficiary-both-roles-20261030 | fix/referral-settlement-calendar-timestamp-20261029 |
| #52 | feat/commission-order-runtime-20261030 | feat/commission-order-snapshots-20261030 |
| #51 | feat/commission-order-snapshots-20261030 | feat/commission-policy-2p5-auction-20261030 |
| #50 | feat/commission-policy-2p5-auction-20261030 | feat/account-active-role-runtime-sync-20261030 |
| #49 | feat/account-active-role-runtime-sync-20261030 | feat/multi-role-account-foundation-20261030 |
| #48 | feat/multi-role-account-foundation-20261030 | feat/scoped-permission-evaluator-core-20261030 |
| #47 | feat/scoped-permission-evaluator-core-20261030 | test/referral-canonical-timestamp-error-20261030 |
| #45 | docs/architecture-decisions-20261030 | test/referral-canonical-timestamp-error-20261030 |
| #44 | test/referral-canonical-timestamp-error-20261030 | fix/referral-settlement-calendar-timestamp-20261029 |
| #42 | fix/referral-settlement-calendar-timestamp-20261029 | test/referral-settlement-timestamp-transition-20261029 |
| #41 | test/referral-settlement-safe-integer-boundary-20261029 | fix/commission-reserve-terminal-states |
| #40 | test/referral-settlement-timestamp-transition-20261029 | fix/commission-reserve-terminal-states |
| #39 | fix/referral-settlement-commit-timestamp-20261029 | fix/commission-reserve-terminal-states |
| #38 | test/referral-settlement-preparing-immutability-20261029 | fix/commission-reserve-terminal-states |
| #37 | docs/reconcile-referral-route-evidence-20261029 | fix/commission-reserve-terminal-states |
| #36 | fix/association-tahawy-amount-validation-20261029 | fix/commission-reserve-terminal-states |
| #35 | feat/separate-commission-ledger-integration | main |
| #31 | ci/free-validation-workflow | main |
| #30 | feat/integrate-project-price-uplift | fix/order-placement-snapshot-guard-minimal |
| #29 | feat/project-price-uplift-calculation | main |
| #28 | docs/commission-ledger-design | main |
| #27 | fix/order-commission-lifecycle | main |
| #26 | test/order-cancellation-stock-restore | main |
| #25 | fix/order-placement-snapshot-guard-minimal | main |
| #24 | fix/product-owner-history-guard-minimal | main |
| #23 | fix/order-reject-soft-deleted-products | main |
| #21 | fix/commission-order-ledger-consistency | main |
| #20 | docs/commerce-ledger-unification-review | main |
| #19 | chore/unify-ci-from-main | main |
| #18 | fix/fulfillment-ledger-invariant | fix/adaptation-check-regex |
| #17 | fix/adaptation-check-regex | feat/merchant-association-pool |
| #15 | fix/fulfillment-allocation-atomicity | feat/merchant-association-pool |
| #13 | feat/merchant-association-pool | fix/minimum-product-price |
| #12 | fix/minimum-product-price | hosting/cloudflare-adapter-test |
| #11 | security/login-ip-limit-base-sync | hosting/cloudflare-adapter-test |
| #10 | security/login-ip-limit-followup | hosting/cloudflare-adapter-test |
| #9 | fix/p0-security-and-commerce | main |
| #8 | feat/primary-secondary-accounts | fix/auth-role-redirect-2026-10-19 |
| #7 | fix/auth-role-redirect-2026-10-19 | main |
| #5 | feat/agent-governance-core | docs/ai-agent-foundation |
| #4 | docs/ai-agent-foundation | main |
| #2 | hosting/cloudflare-adapter-test | hosting/cloudflare-staging-prep |

All fetched PRs were open, Draft, and unmerged at the snapshot. No PR state or base was changed.

## Additional dependency groups

- **Partial reversal drafts:** #71 and #72 are sibling drafts on the same #70 base. #71 is explicitly superseded by #72, but its unique code/tests must be compared before it can be considered safely disposable.
- **Referral timestamp chain:** #44 → #42 → #40; #39, #41, #38, #37 and #36 are additional branches based on `fix/commission-reserve-terminal-states`. #45 and #47 both build from #44's head; #48 → #49 → #50 → #51 → #52 then form a dependent role/commission stack.
- **Referral settlement chain:** #56 → #60 → #64 → #65 → #66 → #68 → #69 → #70 → #72. #57 is based on #60; #67 is a sibling of #68, based on #66. #71 is another sibling of #72, based on #70.
- **Commerce / Association / fulfillment chain:** #2 → #12 → #13 → #17 → #18. #15 is a sibling based on #13. #10 and #11 also use the #2 head as their base. #8 builds on #7; #5 builds on #4.
- **Order/commission cluster:** #25 → #30; #21, #23, #24, #26, #27, #28, #29, #20, #19, #31 and #35 target main directly and therefore need separate compatibility/duplicate-content review rather than automatic stacking.

## Changed-file overlap observations

Changed-file lists were retrieved for #72, #71, #70, #69, #68, #66, #65, #64, #60 and #56.

- #72's changed-file set spans documentation, CircleCI/GitHub workflow configuration, migrations 0150–0170, commerce services, route/dashboard UI, scripts and a broad test set. It is not a narrow reversal-only patch.
- #71 overlaps #72 in `src/lib/commerce/partial-ledger-reversal.ts`, `src/lib/commerce/referral-settlement-sql.ts`, `src/lib/commerce/referral-settlement-writer.ts`, and corresponding reversal/settlement tests and docs. This confirms that #71 cannot be treated as an independent parallel implementation.
- The stacked referral PRs repeatedly touch shared files including `src/lib/commerce/referral-settlement-attribution.ts`, `src/lib/commerce/referral-settlement-snapshot.ts`, and `tests/referral-settlement-attribution.test.ts`, plus the shared `docs/EXECUTION-REGISTER.md`. These paths require a single serial owner/integration lane or explicit contract-level partitioning.
- #70 and #69 both touch the API commerce functions, transaction referral target, RPC security test and CI config. Their shared surfaces require sequential integration.
- #65 and #66 both touch referral attribution/snapshot paths and their tests; their dependency stack is meaningful, not cosmetic.

This is an overlap-risk finding, not a full patch-semantic review. Exact per-file patch comparison and base/head SHA reconciliation remain necessary before any consolidation recommendation.

## Revised PDSE-001 state

**Metadata inventory:** COMPLETE for the 53 open PRs and 70 discovered branches at this snapshot.  
**Dependency classification:** PARTIALLY COMPLETE; major stacks and siblings identified.  
**Changed-file overlap:** PARTIALLY COMPLETE for the referral/settlement core; other clusters remain to inspect.  
**Full commit divergence / unique-content audit:** NOT STARTED.  
**Mutation policy:** no merge, retarget, close, or delete operation performed.


## Patch-level conflict findings — targeted comparisons

The following patches were inspected after the filename inventory:

### Confirmed duplicate/subset patch family: PR #39 vs PR #40

- Both are based on `fix/commission-reserve-terminal-states`.
- Both change exactly `migrations/0122_referral_reserve_reclassification_ledger.sql` and `tests/referral-reserve-reclassification-migration.test.ts`.
- The migration patch is identical: both add `datetime(NEW.committed_at) IS NULL` to the immutable settlement-header guard.
- PR #39 adds the invalid timestamp test to the existing immutability section.
- PR #40 includes that same invalid timestamp assertion and additionally proves a malformed timestamp cannot transition a preparing settlement to committed.
- **Classification:** PR #39's patch is a strict subset of PR #40's tested change. Treat #39 as duplicate/superseded candidate pending full head/commit comparison; do not merge both.
- PR #38 also changes the same test file, but its patch adds distinct preparing-state identity/idempotency immutability assertions. It is complementary, though still shares the same test-file ownership and must be serialized during integration.

### Stale commission-pricing implementation family: PR #29 / PR #30

- Both modify `src/lib/project-pricing.ts` and `tests/project-pricing.test.ts`.
- PR #29's helper calculates a 1% project price uplift and exposes `displayedPriceMinor`.
- PR #30's helper calculates a 1% separate commission and customer total, and integrates the legacy 1% policy through API, migration and UI paths.
- These semantics do not match the later owner-approved 2.5% commission policy with merchant-listed price unchanged and commission separate. Later PRs #50–#52 form the newer 2.5% policy/order-snapshot/runtime stack.
- **Classification:** #29/#30 are historical policy implementations and must not be integrated into the current path without explicit policy-version reconciliation. The shared helper/test paths are a direct conflict, not parallel-safe tasks.

### Broad foundational branches: PR #21 / PR #35

- Both are main-based broad commerce/ledger integration drafts with overlapping core API, migration, UI, CI, package and test surfaces.
- PR #21 contains a large early commerce/ledger migration sequence; PR #35 adds an alternative separate-commission/price-uplift integration and also rewrites several of the same core files.
- Existing `docs/commerce-release-gates.md` identifies migration-prefix collisions between independent early drafts, including #21 and #24/#30. These branches require a canonical migration-history reconciliation before either is considered for integration.
- **Classification:** broad competing foundational drafts; compare unique content and historical policy before any integration. Do not merge both as if independent.

### Referral timestamp and reserve stack

- PR #42 is a broad attribution/timestamp implementation touching migrations 0134–0140, API, ancestry resolver, attribution and snapshot code.
- PR #39/#40 both touch migration 0122 and the same migration test; #38 also touches that test. PR #44 adds a test-only change to the same test file and is based on #42's head.
- PR #36 adds Association TAHAWY amount validation and is based on the common commission-reserve base.
- PR #45 is documentation-only on top of #44; PR #47 is a separate authorization evaluator change on top of #44.
- **Classification:** the timestamp/settlement sequence and its sibling tests must be reconciled in order; authorization review is a separate security lane but cannot be treated as merged or approved merely because it is in the same ancestry.

### UI/API shared-file conflict evidence

- PR #52 touches `commerce.functions.ts`, storefront `index.tsx`, merchant `dashboard.tsx`, commission helpers and shared CI/docs.
- PR #49 also changes `commerce.functions.ts` for role/session integration. This creates a shared API-file conflict within the #47 → #48 → #49 → #50 → #51 → #52 stack; the PR stack order must be preserved.
- PR #30 and #25 both touch `commerce.functions.ts` and snapshot-guard tests; #30 is based on #25, so this is an intended dependency, not independent parallelism.
- PR #70/#69/#68 similarly share API, CI and transaction-referral source files, confirming the settlement stack's sequential integration boundary.

## Updated conflict disposition

- **Do not merge together:** #39 + #40; #29 + #30; any two branches that both independently rewrite the same migration or API/test contract without a reviewed combined patch.
- **Do not discard automatically:** #71, #39, #29, or any older branch. Their unique content must be confirmed against the proposed successor before closure/deletion is considered.
- **Parallel-safe now:** isolated documentation sections, UX mapping, design exploration and test-plan authoring against already-frozen contracts.
- **Sequential now:** migration sequence, shared finance API, referral attribution/snapshot, commission-policy/order runtime and auth/role contract changes.


## Additional patch-surface findings — older commerce, security and agent branches

Changed-file lists were also inspected for PRs #2, #4, #5, #7–#13, #15, #17–#19.

- **Cloudflare / early commerce base:** PR #2 is based on `hosting/cloudflare-staging-prep` and changes workflow/configuration, package, API, storefront and schema tests. PRs #10, #11 and #12 are based on the #2 head; #13 builds on #12. These are a dependent base family, not four independent platform changes.
- **Association / fulfillment alternatives:** PR #13 introduces the merchant Association pool and changes migration 0005, API, dashboard and commission allocation. PR #17 builds on #13 and changes API/security/schema CI surfaces. PR #18 builds on #17 and adds fulfillment/ledger migration changes. PR #15 is a sibling of #17/#18 on the #13 base, but carries a large alternative beneficiary/referral ledger migration sequence and many shared API/security/test files. **#15 must not be combined with #17/#18 without explicit migration and domain reconciliation.**
- **Migration sequence collision risk:** the older #15 branch adds migrations 0006–0021 for a beneficiary/referral-ledger design; #18 adds another 0006/0007 pair and core fulfillment logic; #13 adds a separate 0005 Association migration. These files share numeric prefixes and overlap commerce/API/test surfaces. They represent competing schema histories, not safe parallel migration authorship.
- **Auth/account branch:** #7 is main-based role-aware login; #8 is based on #7 and adds primary/secondary-account and referral economics docs. #9 is a separate main-based P0 security/commerce remediation branch that also changes the API, login/storefront/dashboard and migration 0005. Do not merge these branches without one canonical auth and migration baseline.
- **Agent architecture:** #4 is main-based AI agent architecture documentation; #5 builds on #4 and adds governance/monitoring/task-lifecycle code and tests. These are an early agent foundation and do not constitute the approved PDSE runtime. Reuse only after comparing their contracts with the PDSE ADR and current repo's actual app structure.
- **CI configuration:** #17/#18/#2/#7/#9/#10/#11/#12/#13/#15 contain overlapping GitHub workflow or adaptation-check changes; PR #19 changes CircleCI configuration and one landing contract test; PR #31 adds a GitHub validation workflow. CI consolidation must be a dedicated owner-reviewed task, not a side effect of finance or UI work.

## Revised overlap conclusion

The repository has at least four broad historical architecture/schema families: (1) current 2026-11 referral/settlement stack, (2) 2026-10 commission/account-role stack, (3) early commerce/Association/beneficiary-ledger stacks, and (4) early AI-agent/CI/security branches. They cannot be collapsed into a single "parallel PR" queue by branch name. The PDSE graph must represent parent/base relationships, shared file ownership, migration history, and policy supersession as separate edge types.


## Changed-file inventory coverage update — 2026-11-10

Changed-file filename lists have now been retrieved for **all 53 open PRs** in the repository-scoped search snapshot. This closes the filename-list inventory gap for that 53-PR set.

The patch-semantic review remains targeted rather than exhaustive. Exact patch content was inspected for the highest-risk duplicate/conflicting groups (#39/#40/#38 and #29/#30), and filename overlap was classified for the major referral/settlement, commission/account-role, commerce/Association/fulfillment, auth/security and agent/CI families.

**Current evidence state:**
- PR head/base metadata: complete for all 53 PRs.
- Changed-file names: complete for all 53 PRs.
- Major parent/base stacks: classified.
- High-risk duplicate/subset patches: targeted patch comparison completed.
- Full per-file patch semantic and migration-order reconciliation: not complete.
- Branch tip SHA, ahead/behind and no-PR branch ownership: not complete for all 74 branches.

No PR or branch state was mutated.


## Git commit-graph comparison — targeted high-risk branches

The GitHub compare endpoint was used on selected PR head/base pairs. This tests actual ancestry rather than trusting PR metadata alone.

| Declared base | Head | Compare status | Ahead | Behind | Finding |
|---|---|---:|---:|---:|---|
| feat/automatic-referral-settlement-after-fulfillment-20261103 | feat/partial-reversal-on-referral-settlement-stack-20261104 (#72) | ahead | 1495 | 0 | Head contains base ancestry; compare reports a very large accumulated history |
| feat/commission-250bp-referral-writer-integration-20261103 | feat/automatic-referral-settlement-after-fulfillment-20261103 (#70) | ahead | 60 | 0 | Ancestry aligns |
| feat/referral-settlement-atomic-writer-20261103 | feat/commission-250bp-referral-writer-integration-20261103 (#69) | diverged | 11 | 40 | PR base declaration does not match a clean ancestry chain |
| feat/transaction-referral-target-next-hop-20261103 | feat/referral-settlement-atomic-writer-20261103 (#68) | ahead | 68 | 0 | Ancestry aligns |
| feat/referral-tree-path-contributions-prstack-20261102 | feat/transaction-referral-target-next-hop-20261103 (#66) | diverged | 33 | 43 | Diverged despite declared stack |
| feat/automatic-referral-settlement-after-fulfillment-20261103 | feat/immutable-partial-ledger-reversals-20261103 (#71) | diverged | 72 | 41 | Superseded draft is not a clean sibling at current branch tips |
| feat/transaction-referral-target-next-hop-20261103 | feat/referral-settlement-writer-20261103 (#67) | diverged | 22 | 5 | Sibling writer branch diverged |
| feat/referral-settlement-audit-ledger-20261031 | fix/referral-surplus-reason-guard-v2-20261030 (#57) | diverged | 19 | 74 | Side branch is substantially behind its declared base |
| fix/referral-settlement-calendar-timestamp-20261029 | test/referral-canonical-timestamp-error-20261030 (#44) | diverged | 1 | 144 | Test branch is stale/diverged from its declared base |
| test/referral-settlement-timestamp-transition-20261029 | fix/referral-settlement-calendar-timestamp-20261029 (#42) | ahead | 197 | 0 | Ancestry aligns |
| fix/commission-reserve-terminal-states | fix/referral-settlement-calendar-timestamp-20261029 (#42) | diverged | 200 | 3103 | Base branch is far ahead of this historical head |
| fix/commission-reserve-terminal-states | fix/referral-settlement-commit-timestamp-20261029 (#39) | diverged | 2 | 3103 | Base branch is far ahead of this historical head |
| test/referral-canonical-timestamp-error-20261030 (#44) | feat/scoped-permission-evaluator-core-20261030 (#47) | ahead | 1 | 0 | Ancestry aligns |
| feat/scoped-permission-evaluator-core-20261030 (#47) | feat/multi-role-account-foundation-20261030 (#48) | ahead | 3 | 0 | Ancestry aligns |
| feat/multi-role-account-foundation-20261030 (#48) | feat/account-active-role-runtime-sync-20261030 (#49) | ahead | 1 | 0 | Ancestry aligns |
| feat/commission-policy-2p5-auction-20261030 (#50) | feat/commission-order-snapshots-20261030 (#51) | ahead | 6 | 0 | Ancestry aligns |
| feat/commission-order-snapshots-20261030 (#51) | feat/commission-order-runtime-20261030 (#52) | ahead | 26 | 0 | Ancestry aligns |
| fix/order-placement-snapshot-guard-minimal (#25) | feat/integrate-project-price-uplift (#30) | ahead | 114 | 0 | Ancestry aligns |
| main | feat/project-price-uplift-calculation (#29) | diverged | 2 | 25 | Historical branch is behind current main |
| feat/merchant-association-pool (#13) | fix/adaptation-check-regex (#17) | ahead | 21 | 0 | Ancestry aligns |
| fix/adaptation-check-regex (#17) | fix/fulfillment-ledger-invariant (#18) | ahead | 45 | 0 | Ancestry aligns |
| feat/merchant-association-pool (#13) | fix/fulfillment-allocation-atomicity (#15) | ahead | 461 | 0 | Very large accumulated branch delta |
| fix/minimum-product-price (#12) | feat/merchant-association-pool (#13) | ahead | 80 | 0 | Ancestry aligns |
| hosting/cloudflare-adapter-test (#2) | fix/minimum-product-price (#12) | diverged | 18 | 4 | Diverged despite declared stack |
| hosting/cloudflare-staging-prep | hosting/cloudflare-adapter-test (#2) | diverged | 64 | 21 | Hosting base and adapter branch diverged |
| main | feat/separate-commission-ledger-integration (#35) | diverged | 486 | 40 | Large historical divergence |
| main | fix/commission-order-ledger-consistency (#21) | diverged | 508 | 40 | Large historical divergence; same merge base as #35 |
| main | fix/p0-security-and-commerce (#9) | diverged | 120 | 25 | Stale/diverged security branch |
| main | fix/auth-role-redirect-2026-10-19 (#7) | diverged | 35 | 25 | Stale/diverged auth branch |
| fix/auth-role-redirect-2026-10-19 (#7) | feat/primary-secondary-accounts (#8) | ahead | 45 | 0 | Ancestry aligns |
| main | docs/ai-agent-foundation (#4) | diverged | 4 | 40 | Stale/diverged documentation base |
| docs/ai-agent-foundation (#4) | feat/agent-governance-core (#5) | ahead | 145 | 0 | Ancestry aligns |
| main | ci/free-validation-workflow (#31) | diverged | 2 | 25 | CI branch behind main |
| main | chore/unify-ci-from-main (#19) | diverged | 3 | 25 | CI branch behind main |
| main | fix/product-owner-history-guard-minimal (#24) | diverged | 6 | 25 | Stale/diverged product-history branch |

**Interpretation and limitations:**
- Several declared PR stacks are cleanly ahead, but important referral/settlement branches (#69, #66, #71, #67, #57, #44) are diverged from their declared bases.
- Historical branches #42/#39/#9/#7/#4/#29/#31/#19/#24 are behind the current mainline or their declared base. Their patches may still contain unique work, but must be rebased/reconciled only after preserving and comparing that content.
- #21 and #35 share the same merge base against main and both carry hundreds of commits plus large file sets. Their integration requires a deliberate canonical baseline, not simple PR ordering.
- Ahead/behind counts are commit-graph facts at this snapshot; they do not measure code quality, test success, or semantic compatibility.
- This was a targeted comparison set, not all 70 branch tips. Remaining branches need the same exact-base comparison before the repository graph is complete.

## PDSE safety rule added from commit-graph evidence

A PR base field is an intended review target, not proof that the head is a descendant of the base's current tip. Before scheduling, retargeting or integrating any work package, PDSE must verify the exact base/head SHAs, merge base, ahead/behind counts, changed-file overlap and policy/contract version. A diverged pair is blocked from automatic scheduling until manually reconciled.


## Branch-count reconciliation — 2026-11-10

A fresh branch search returned 74 unique branch names (74 on the first response page; the returned continuation cursor produced no additional names). The inventory's code block was reconciled against the live list and the previously omitted branch `fix/smarter-testing-junit-upload` was added. The earlier count of 70 in this document was an undercount and is superseded. The pre-existing `PDSE-REPOSITORY-BRANCH-PR-INVENTORY-20261110.md` also recorded 74 branches at its earlier snapshot.


## Pairwise head-to-head comparisons — sibling containment checks

Additional comparisons between sibling PR heads refine the duplicate/supersession findings:

| Head A | Head B | Status | A ahead of B | B ahead of A | Result |
|---|---|---:|---:|---:|---|
| feat/separate-commission-ledger-integration (#35) | fix/commission-order-ledger-consistency (#21) | diverged | 152 | 130 | Independent competing histories; neither contains the other |
| fix/referral-settlement-commit-timestamp (#39) | test/referral-settlement-timestamp-transition (#40) | ahead (B relative to A) | 0 | 1 | #40 is one commit ahead of #39 and contains its head ancestry; patch inspection also showed #40 includes #39's guard/test plus an additional transition assertion |
| feat/immutable-partial-ledger-reversals (#71) | feat/partial-reversal-on-referral-settlement-stack (#72) | diverged | 72 | 1536 | Despite #71's superseded title, #72 does not descend from #71; unique-content review is mandatory before treating #71 as disposable |
| feat/referral-settlement-writer (#67) | feat/referral-settlement-atomic-writer (#68) | diverged | 22 | 73 | Competing sibling writer histories; neither can be merged as an assumed superset |
| fix/referral-surplus-reason-guard-v2 (#57) | feat/referral-settlement-audit-ledger (#60) | diverged | 19 | 74 | #57 is not a clean descendant of its declared base at current tips |

**Important correction:** the word "superseded" in PR #71's title is a review label, not proof of commit ancestry or complete code replacement. Retain #71 until its unique patch content is reconciled against #72. Conversely, #39 is proven to be contained in #40's current head ancestry; this is a stronger basis for a supersession recommendation, but still not authorization to close it automatically.


## Current PR and no-open-PR branch reconciliation — 2026-11-10

A fresh repository-scoped search after the PDSE PR became indexed returns **54 open PRs**, not 53. The 54th result is this PDSE draft:

| PR | Head branch | Base branch | State |
|---|---|---|---|
| #74 | docs/parallel-development-engine-20261110 | feat/partial-reversal-on-referral-settlement-stack-20261104 | Open, Draft, unmerged |

The earlier 53-PR table remains the initial search snapshot; PR #74 is additive. The latest branch search returns 74 unique branches. Matching the 54 current PR head branches against those 74 branch names leaves **20 branches without a current open PR head**:

```text
chore/clean-baseline-audit
chore/cleanup-baseline-audit
chore/enable-smarter-testing
chore/four-copy-merge-inventory
ci/circleci-free-validation
diagnostic/cbe-worker-access-20261107
feat/commission-party-fees-20261030
feat/scoped-permission-evaluator-20261030
feat/stockout-route-chain-snapshots-20261101-v2
feat/stockout-route-chain-snapshots-20261101
fix/align-ledger-tests-with-current-guards
fix/arabic-product-validation-feedback
fix/commission-reserve-terminal-states
fix/order-idempotency
fix/referral-settlement-canonical-timestamp-20261030
fix/referral-surplus-reason-guard-20261030
fix/smarter-testing-junit-upload
hosting/cloudflare-staging-prep
main
test/chatgpt-write-access-20261026
```

These are "no current open PR head" branches, not automatically abandoned branches. Some are base branches used by existing PR stacks; others may contain unique work and require ownership/commit inspection. No branch was deleted or modified.

### Selected no-open-PR branch comparisons

| Base | No-PR branch | Status | Ahead | Behind | Initial interpretation |
|---|---|---:|---:|---:|---|
| main | fix/commission-reserve-terminal-states | diverged | 5469 | 40 | Historical base with very large divergence; many PR stacks depend on it |
| main | fix/order-idempotency | diverged | 24 | 25 | Small but diverged order retry branch |
| fix/order-placement-snapshot-guard-minimal | fix/order-idempotency | diverged | 24 | 3 | Distinct work; not a clean descendant |
| main | fix/referral-settlement-canonical-timestamp-20261030 | diverged | 2370 | 40 | Historical timestamp branch; not a clean descendant of current main |
| fix/referral-settlement-calendar-timestamp-20261029 | fix/referral-settlement-canonical-timestamp-20261030 | diverged | 1 | 197 | Very stale relative to calendar-timestamp head |
| main | fix/referral-surplus-reason-guard-20261030 | diverged | 2578 | 40 | Historical guard branch |
| fix/referral-surplus-reason-guard-v2-20261030 | fix/referral-surplus-reason-guard-20261030 | behind | 0 | 26 | No unique ahead commits relative to v2 at this snapshot |
| main | feat/commission-party-fees-20261030 | diverged | 2567 | 40 | Historical party-fee branch |
| feat/commission-policy-2p5-auction-20261030 | feat/commission-party-fees-20261030 | diverged | 145 | 12 | Diverged from current 2.5% policy base |
| main | feat/scoped-permission-evaluator-20261030 | diverged | 2426 | 40 | Historical authorization branch |
| main | feat/stockout-route-chain-snapshots-20261101-v2 | diverged | 2566 | 40 | Old alternate stockout history |
| feat/stockout-route-chain-snapshots-prstack-20261101 | feat/stockout-route-chain-snapshots-20261101-v2 | behind | 0 | 150 | No unique ahead commits relative to current PR-stack branch at this snapshot |
| main | feat/stockout-route-chain-snapshots-20261101 | behind | 0 | 13 | Stale branch with no ahead commits relative to main |
| main | fix/align-ledger-tests-with-current-guards | diverged | 824 | 40 | Historical test-harness branch |
| main | chore/enable-smarter-testing | diverged | 818 | 40 | Historical CI/test tooling branch |

Other no-open-PR branches remain unclassified by commit graph: chore/clean-baseline-audit, chore/cleanup-baseline-audit, chore/four-copy-merge-inventory, ci/circleci-free-validation, diagnostic/cbe-worker-access-20261107, fix/arabic-product-validation-feedback, fix/smarter-testing-junit-upload, hosting/cloudflare-staging-prep, and test/chatgpt-write-access-20261026. `main` is the default integration base, not an orphan.

**Disposition:** no-PR branches are now enumerated and a high-risk subset compared. Do not delete or retarget any of them until unique-content, commit-tip, branch-owner and dependency evidence is complete.


### Remaining no-open-PR branch comparison results

Additional no-PR branch tips compared against current `main`:

| Branch | Status vs main | Ahead | Behind | Files in comparison |
|---|---:|---:|---:|---:|
| chore/clean-baseline-audit | diverged | 13 | 25 | 3 |
| chore/cleanup-baseline-audit | diverged | 11 | 25 | 3 |
| chore/four-copy-merge-inventory | diverged | 81 | 25 | 15 |
| ci/circleci-free-validation | behind | 0 | 25 | 0 |
| diagnostic/cbe-worker-access-20261107 | diverged | 3730 | 40 | 300 |
| fix/arabic-product-validation-feedback | diverged | 352 | 40 | 46 |
| fix/smarter-testing-junit-upload | diverged | 819 | 40 | 130 |
| hosting/cloudflare-staging-prep | diverged | 28 | 40 | 9 |
| test/chatgpt-write-access-20261026 | diverged | 1014 | 40 | 142 |

The `ci/circleci-free-validation` branch is behind main with no unique ahead commits at this snapshot. `chore/clean-baseline-audit` and `chore/cleanup-baseline-audit` are near-duplicate candidates by small diff size but have not had their exact patches compared. Several no-PR branches show very large historical divergence; commit counts and file counts alone are not evidence of useful unique work.

**No-PR branch inventory status:** all 20 branches without an open PR head are now enumerated. A targeted subset has been compared against main or related active branches; complete commit/file/ownership reconciliation remains open. Do not delete branches based on this snapshot.
