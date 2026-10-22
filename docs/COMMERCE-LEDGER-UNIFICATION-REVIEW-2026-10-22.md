# SWENETR Commerce Ledger Unification Review
Date: 2026-10-22
Status: Review artifact only; no migrations or production changes approved.

## Decision
Do not merge PR #15 and PR #18 directly. Both branches diverge from `main` and include changes beyond the fulfillment invariant. Their migration `0006` files are not equivalent.

## Findings from source inspection
- `main` currently has the commerce-core schema in `migrations/0002_commerce_core.sql`, including orders and order events, but the fetched `main` migration does not define `commission_allocations`.
- PR #15 adds a much broader migration chain starting with `0005_merchant_association_pool.sql`, followed by `0006_fulfillment_allocation_invariant.sql` and ledger/referral migrations through `0021`. It also adds fulfillment/cancellation service code and isolated D1 test harnesses.
- PR #18's `0006_fulfillment_ledger_invariant.sql` adds a narrower order/commission trigger set, but its branch also modifies `0002_commerce_core.sql` and contains duplicate CircleCI paths (`.circleci/config.yml` and `circleci/config.yml`).
- PR #15's fulfillment service writes commission allocation before the order transition and keeps unresolved referral entitlement held. This is directionally safer, but it must be reviewed with the exact migration chain and its D1 batch behavior.
- The reported successful CI run on PR #15 is for an earlier SHA, not the current PR head. PR #18 has no usable step logs in the referenced run. Neither is current-head verification.
- `main`'s `.github/workflows/verify.yml` currently runs UI/adaptation checks, typecheck, unit tests, and production bundle build. It does not run the added D1 migration/HTTP security checks, and `package.json` on `main` has no `build:cloudflare` script.

## Safe integration sequence
1. Treat `main` as the integration base and preserve all open branches/PRs.
2. Reconcile schema history first: determine whether `0005` is absent from `main` intentionally, verify every migration from `0002` onward is sequential, and never rewrite an already-applied migration.
3. Choose exactly one canonical `0006` invariant migration after the full schema that creates `commission_allocations` is present. It must cover both new fulfilled-order inserts and transitions to fulfilled, plus allocation insertion constraints.
4. Integrate service changes so a single D1 batch inserts a unique allocation first, transitions only the matching accepted order using the exact new allocation ID, and checks both statement change counts. Confirm batch atomic rollback on every failed statement.
5. Integrate the full referral/association ledger as a coherent set, not selected files alone. Preserve unresolved entitlements as held; do not pay or release funds.
6. Add/retain upgrade coverage from a database at the last already-released migration, with representative existing data and foreign keys, alongside clean-install migration coverage.
7. Before release, run the full authorized checks on the exact candidate SHA: schema/migration suite, real local D1 service tests, HTTP authorization/session tests, typecheck, unit tests, and production build. No tests were run as part of this review.

## CI unification decision
- Keep GitHub Actions as the known workflow on `main`.
- PR #19 adds a CircleCI config from `main`, but this only creates a second CI definition; it does not prove CircleCI is enabled or select one canonical provider.
- Do not delete either provider's configuration until CircleCI project settings and desired provider ownership are confirmed. If both are retained, keep their command lists equivalent and document why both are needed.
- Keep `.circleci/config.yml` as the only proposed CircleCI path; do not add `circleci/config.yml` as a duplicate.

## Explicit safety boundaries
No tests, pipelines, migrations, deployments, payout transitions, or production database writes were run or authorized by this review. This document does not certify the implementation as production-ready.
