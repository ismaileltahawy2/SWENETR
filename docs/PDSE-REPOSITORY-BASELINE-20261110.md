# PDSE Repository / Branch / Pull Request Baseline — 2026-11-10

**Purpose:** Initial evidence snapshot for PDSE-001. This is an inventory, not a merge recommendation.
**Repository:** ismaileltahawy2/SWENETR
**Snapshot date:** 2026-11-10
**Inventory branch:** docs/parallel-development-engine-20261110
**Coverage:** GitHub open-PR search returned 53 results; branch search returned 70 branch names across two pages (69 in first page, 1 in second). This document classifies the verified dependency chains and records the remaining inventory obligation. It does not claim a full file-level overlap analysis of all 53 PRs.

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

The branch search returned the following 70 branch names:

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
