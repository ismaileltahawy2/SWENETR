# PDSE Baseline — Branch and Pull Request Inventory

**Snapshot date:** 2026-11-10  
**Repository:** ismaileltahawy2/SWENETR (private; default branch reported as main)  
**Purpose:** Initial read-only inventory for PDSE-001.  
**Evidence boundary:** Branch names came from GitHub branch search; PR relationships came from fetching each open PR. This inventory does not include commit-SHA reconciliation, complete diff overlap, per-PR CI checks, or merge-conflict proof. Do not infer those fields.

## Summary

- **53 open pull requests** were returned by the repository-scoped GitHub search.
- All 53 fetched PR records reported open, Draft, and unmerged.
- **PR #71** explicitly identifies itself as superseded by PR #72 and says it is retained as historical review evidence only.
- **PR #72** is the current successor review vehicle for the partial-reversal work and is based on PR #70's branch.
- The PR graph contains long stacked chains, multiple siblings targeting the same base, and independent PRs targeting main. Treating every branch as independently mergeable would be unsafe.
- The branch search returned 73 branch names on the first page and one additional branch on the next page (74 returned names total). This is a search snapshot, not proof that every branch has an open PR.
- Exact-head CI was not collected for all 53 PRs. No CI result should be inferred from a PR title, historical body text, or another branch's result.

## Open PR relationship table

All rows below were fetched as open, Draft, and unmerged at the snapshot.

| PR | Head branch | Base branch | Initial classification |
|---:|---|---|---|
| 72 | feat/partial-reversal-on-referral-settlement-stack-20261104 | feat/automatic-referral-settlement-after-fulfillment-20261103 | Current successor stack; financial review |
| 71 | feat/immutable-partial-ledger-reversals-20261103 | feat/automatic-referral-settlement-after-fulfillment-20261103 | Explicitly superseded by #72; retain as historical evidence |
| 70 | feat/automatic-referral-settlement-after-fulfillment-20261103 | feat/commission-250bp-referral-writer-integration-20261103 | Settlement stack |
| 69 | feat/commission-250bp-referral-writer-integration-20261103 | feat/referral-settlement-atomic-writer-20261103 | Settlement stack |
| 68 | feat/referral-settlement-atomic-writer-20261103 | feat/transaction-referral-target-next-hop-20261103 | Settlement stack |
| 67 | feat/referral-settlement-writer-20261103 | feat/transaction-referral-target-next-hop-20261103 | Sibling settlement writer; overlap review required |
| 66 | feat/transaction-referral-target-next-hop-20261103 | feat/referral-tree-path-contributions-prstack-20261102 | Settlement stack |
| 65 | feat/referral-tree-path-contributions-prstack-20261102 | feat/stockout-route-chain-snapshots-prstack-20261101 | Settlement stack |
| 64 | feat/stockout-route-chain-snapshots-prstack-20261101 | feat/referral-settlement-audit-ledger-20261031 | Commerce/referral stack |
| 60 | feat/referral-settlement-audit-ledger-20261031 | fix/referral-beneficiary-both-roles-20261030 | Audit/referral stack |
| 57 | fix/referral-surplus-reason-guard-v2-20261030 | feat/referral-settlement-audit-ledger-20261031 | Sibling finance guard |
| 56 | fix/referral-beneficiary-both-roles-20261030 | fix/referral-settlement-calendar-timestamp-20261029 | Referral identity stack |
| 52 | feat/commission-order-runtime-20261030 | feat/commission-order-snapshots-20261030 | Commission order stack |
| 51 | feat/commission-order-snapshots-20261030 | feat/commission-policy-2p5-auction-20261030 | Commission order stack |
| 50 | feat/commission-policy-2p5-auction-20261030 | feat/account-active-role-runtime-sync-20261030 | Commission policy stack |
| 49 | feat/account-active-role-runtime-sync-20261030 | feat/multi-role-account-foundation-20261030 | Account-role stack |
| 48 | feat/multi-role-account-foundation-20261030 | feat/scoped-permission-evaluator-core-20261030 | Account-role stack |
| 47 | feat/scoped-permission-evaluator-core-20261030 | test/referral-canonical-timestamp-error-20261030 | Authorization stack |
| 45 | docs/architecture-decisions-20261030 | test/referral-canonical-timestamp-error-20261030 | Architecture documentation |
| 44 | test/referral-canonical-timestamp-error-20261030 | fix/referral-settlement-calendar-timestamp-20261029 | Referral timestamp stack |
| 42 | fix/referral-settlement-calendar-timestamp-20261029 | test/referral-settlement-timestamp-transition-20261029 | Referral timestamp stack |
| 41 | test/referral-settlement-safe-integer-boundary-20261029 | fix/commission-reserve-terminal-states | Sibling regression test |
| 40 | test/referral-settlement-timestamp-transition-20261029 | fix/commission-reserve-terminal-states | Referral timestamp regression |
| 39 | fix/referral-settlement-commit-timestamp-20261029 | fix/commission-reserve-terminal-states | Sibling timestamp fix |
| 38 | test/referral-settlement-preparing-immutability-20261029 | fix/commission-reserve-terminal-states | Sibling immutability test |
| 37 | docs/reconcile-referral-route-evidence-20261029 | fix/commission-reserve-terminal-states | Sibling route-evidence docs |
| 36 | fix/association-tahawy-amount-validation-20261029 | fix/commission-reserve-terminal-states | Association validation |
| 35 | feat/separate-commission-ledger-integration | main | Independent finance integration; policy/history review |
| 31 | ci/free-validation-workflow | main | CI workflow candidate |
| 30 | feat/integrate-project-price-uplift | fix/order-placement-snapshot-guard-minimal | Order pricing stack |
| 29 | feat/project-price-uplift-calculation | main | Independent calculator |
| 28 | docs/commission-ledger-design | main | Finance documentation |
| 27 | fix/order-commission-lifecycle | main | Commerce/commission lifecycle |
| 26 | test/order-cancellation-stock-restore | main | Commerce regression test |
| 25 | fix/order-placement-snapshot-guard-minimal | main | Order snapshot guard |
| 24 | fix/product-owner-history-guard-minimal | main | Product ownership/history guard |
| 23 | fix/order-reject-soft-deleted-products | main | Order/product guard |
| 21 | fix/commission-order-ledger-consistency | main | Commerce ledger consistency |
| 20 | docs/commerce-ledger-unification-review | main | Commerce architecture documentation |
| 19 | chore/unify-ci-from-main | main | CI configuration candidate |
| 18 | fix/fulfillment-ledger-invariant | fix/adaptation-check-regex | Fulfillment invariant stack |
| 17 | fix/adaptation-check-regex | feat/merchant-association-pool | CI/adaptation stack |
| 15 | fix/fulfillment-allocation-atomicity | feat/merchant-association-pool | Fulfillment atomicity sibling |
| 13 | feat/merchant-association-pool | fix/minimum-product-price | Association/commerce stack |
| 12 | fix/minimum-product-price | hosting/cloudflare-adapter-test | Commerce validation stack |
| 11 | security/login-ip-limit-base-sync | hosting/cloudflare-adapter-test | Security sibling |
| 10 | security/login-ip-limit-followup | hosting/cloudflare-adapter-test | Security sibling/follow-up |
| 9 | fix/p0-security-and-commerce | main | Independent security candidate |
| 8 | feat/primary-secondary-accounts | fix/auth-role-redirect-2026-10-19 | Account architecture stack |
| 7 | fix/auth-role-redirect-2026-10-19 | main | Authentication candidate |
| 5 | feat/agent-governance-core | docs/ai-agent-foundation | Agent governance stack |
| 4 | docs/ai-agent-foundation | main | Agent architecture documentation |
| 2 | hosting/cloudflare-adapter-test | hosting/cloudflare-staging-prep | Hosting adapter stack |

## First dependency clusters

1. **Current finance/referral settlement chain:** #56 → #60 → #64 → #65 → #66 → #68 → #69 → #70 → #72, with #57 as a sibling of #60 and #67 as a sibling of #68. #71 is explicitly superseded. This is a dependency chain, not a set of independent merge candidates.
2. **Referral timestamp / canonicalization cluster:** #40 → #42 → #44, with #39, #41, #37, #38, and #36 based on the same earlier commission-reserve branch. #56 also depends on the #42 branch.
3. **Commission order and role chain:** #47 → #48 → #49 → #50 → #51 → #52, with #45 as a documentation sibling based on the canonical timestamp branch.
4. **Hosting/security/Association chain:** #2 is the base for #10, #11 and #12; #12 → #13; #13 has siblings #15 and #17; #17 → #18. #9 is a separate main-based security candidate.
5. **Main-based independent candidates:** #19, #20, #21, #23, #24, #25, #26, #27, #28, #29, #31 and #35 target main. Their diffs and policy compatibility still require review before any integration decision.
6. **Agent architecture:** #4 → #5. This is a separate architecture stack and must be reconciled with PDSE rather than silently duplicated.

## Immediate inventory gaps

- Fetch exact head/base commit SHAs for every PR and compare each child head against its declared base.
- Collect exact-head CircleCI/GitHub Actions checks for each PR; identify missing, pending, failed, or stale checks.
- Compute changed-file overlap and migration/schema overlap across PRs.
- Detect whether child PRs contain their base PR's commits and whether any stack has stale or conflicting parent heads.
- Confirm PR labels, reviews, unresolved threads, and mergeability immediately before any proposed integration.
- Reconcile all 74 returned branch names against open PRs and classify branches without PRs as active, retained, obsolete, or unknown. Do not delete any branch in this inventory phase.

## Safety decision

No PR was merged, closed, retargeted, rebased, or deleted during this inventory. The new PDSE documentation branch is separate from the existing finance PR stack. All merge, deployment, migration, financial-state, and payout actions remain separately gated.


## Follow-up snapshot — 2026-11-10

A later live search after the PDSE draft became indexed returned **54 open PRs** (the original table above records the initial 53-result snapshot). The additional PR is #74, `docs/parallel-development-engine-20261110`, based on PR #72's head branch. The branch search currently returns 74 unique branches.

For the updated PR head/base, changed-file, patch-conflict, commit-graph, and no-open-PR branch analysis, see `docs/PDSE-REPOSITORY-BASELINE-20261110.md`. The initial inventory above is retained as a dated evidence snapshot, not overwritten history.
