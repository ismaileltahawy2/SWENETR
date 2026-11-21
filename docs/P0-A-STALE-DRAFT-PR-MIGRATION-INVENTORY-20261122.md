# SWENETR — Stale Draft PR and Migration Inventory Audit
**Date:** 2026-11-22  
**Repository:** `ismaileltahawy2/SWENETR`  
**Audited branch:** `fix/commission-reserve-terminal-states`  
**Audited head:** `cbf1fb7d6abe11fc4ce811c32a4187eac3bbf08b`

## Exact-head CI evidence
- CircleCI context `ci/circleci: verify` is **success** for the audited head.
- Exact workflow job: https://app.circleci.com/workflow/54c67012-cc0c-460f-9044-865b6a6f68db/job/8080ff5a-b23e-4d1b-871e-9163110ec14b
- GitHub Actions runs #3895–#3902 are failures on earlier commits; their inspected jobs have no assigned runner and stop before test execution. They are not evidence of test assertion failures.
- The configured CircleCI job is the active verification source. A green status applies only to the exact SHA and configured checks; it does not prove hosted D1 or production behavior.

## Migration inventory refresh
Recursive tree inspection at the audited head found:
- 258 numbered SQL migration files.
- 250 unique numeric prefixes.
- Highest prefix: 0269.
- Seven duplicate-prefix groups: 0116, 0117, 0118, 0119, 0122, 0123, and 0268.
- Prefix 0268 currently contains:
  - `0268_association_minor_reward_positive_amount_guard.sql`
  - `0268_association_tahawy_identity_review_holds.sql`
- Prefix 0269 currently contains `0269_association_tahawy_amount_canonical_guard.sql`.
- The next unused prefix after the current maximum is 0270. This is an inventory observation, not authorization to create a migration.

## Draft PR reconciliation — do not merge stale heads
### PR #36 — TAHAWY Association canonical amount guard
- Draft head: `1db4daf3b52ea085d74f35494758633a84c343c4`; recorded base: `548fb0a9d059466dfa5164fda0733959ba87bf4d`.
- Its proposed migration path is `migrations/0133_association_tahawy_amount_canonical_guard.sql`, which conflicts by numeric prefix with the already-existing `0133_versioned_commission_rate_rebuild.sql`.
- The active branch already contains the equivalent canonical-positive-string trigger in `migrations/0269_association_tahawy_amount_canonical_guard.sql`, and the active `tests/association-tahawy-pool-guard.test.ts` includes noncanonical amount rejection coverage.
- Disposition: **superseded on the active branch**. Do not merge PR #36 or reintroduce its 0133 migration. Keep the draft open pending owner review/administrative cleanup.

### PR #39 and PR #40 — referral settlement timestamp guard
- Both draft PRs are based on the old recorded base `548fb0a9d059466dfa5164fda0733959ba87bf4d`.
- The active `migrations/0122_referral_reserve_reclassification_ledger.sql` already rejects a null or unparsable `committed_at` on the preparing-to-committed transition using `datetime(NEW.committed_at) IS NULL`.
- The active `tests/referral-reserve-reclassification-migration.test.ts` contains the malformed timestamp rejection assertion and verifies the settlement remains in `preparing`.
- Disposition: **the relevant migration and regression coverage are already present on the active branch**. Do not merge either stale draft PR into the active branch. Keep both drafts open pending owner review/administrative cleanup.

## Safety and remaining work
- No branch ref, PR state, migration, source file, database, financial record, or deployment was changed by this audit.
- No settlement, payout, reserve release, or money movement was performed.
- Do not renumber or rewrite historical migrations to address the observed duplicate prefixes; the migration runner uses full filenames and the existing historical order must remain intact unless a specific migration-ledger defect is demonstrated.
- Next Phase 0 action: reconcile the remaining open draft PR heads against the current active branch by file-level overlap and exact commit ancestry; classify each as already superseded, independently applicable, conflicting, or blocked. Only after that inventory should a specific PR be retargeted or closed.
- Continue the ordered Phase 2 schema audit only when the PR inventory identifies a concrete, unblocked schema defect. Keep all commission policy and release gates unchanged.

### Additional stale draft PR checks

The remaining direct-child draft PRs #38 and #41 were compared against the active branch:

- PR #38 proposes tests proving that a `preparing` referral-settlement row cannot have its attribution snapshot or idempotency key rewritten. The active `tests/referral-reserve-reclassification-migration.test.ts` already contains both mutation-rejection assertions.
- PR #41 proposes a maximum-safe-integer conservation test for the referral settlement planner. The active `tests/referral-settlement-plan.test.ts` already contains the maximum-safe-integer pool test and checks exact conservation of tree and transaction components.
- Disposition: both proposed test changes are **already present on the active branch**. Do not merge these stale draft PR heads into the active branch. Keep the drafts open pending owner review/administrative cleanup.

PR #37 is documentation-only and its active-branch document has since grown beyond the PR branch version. Treat it as a historical documentation proposal, not as a merge candidate; review any genuinely missing semantic correction by comparing the current full document, not by merging the old PR wholesale.

## Newer draft PR risk review — 2026-11-22

### PR #81 — populated stockout-route rebuild regression
- The draft adds a fulfilled order, a 250-basis-point commission allocation, and route fulfillment evidence to the child-first DDL rebuild fixture.
- Its own PR description records a test-provenance defect: the fixture's `createDatabase()` enumerates the tracked `migrations/` directory, while the draft's stated target tree contains only migrations `0001`–`0004`, none of which creates the stockout route/evidence graph. The reported CircleCI success therefore does not prove this specific regression test executed against the intended schema.
- Required next step: trace the actual test runner invocation, test discovery, fixture migration source and test logs at exact SHA `3b5a6cdaceff8fb265bfec4b10faf3e1243d9136`. Fix the fixture to consume the canonical migration source or a clearly versioned schema fixture, then prove the test is discovered and executed. Add populated horizontal entitlement and transaction-referral reward rows only after the fixture source is valid.
- Disposition: **verification blocked by test provenance**. Do not merge or cite the green status as proof of populated-route rebuild safety.

### PR #78 — owner-approved Budget Surplus linked correction
- The draft implements an append-only, exact-full-amount linked reversing entry. The original remains immutable; requester, approver, executor and independent auditor are required to be distinct; effective-balance offset occurs only after the latest independent audit is verified.
- The PR explicitly keeps accounting execution and independent audit RPCs fail-closed because the identity model does not yet authenticate a dedicated accounting service principal or persisted, revocable delegation grant.
- PR #78 is stacked on PR #77's execution-control/architecture branch, not on the audited active branch. It must be reviewed as a dependency stack; do not cherry-pick only migration 0209 or UI/functions without its identity and policy prerequisites.
- Required next step: review the complete #77 → #78 stack together, prove the accounting principal and delegation grant are issued only by an authorized owner, bind executor/auditor identities to those grants, and test revocation/expiry, role separation, retry, lost acknowledgement and audit re-audit. Until then keep execution and effective-balance mutation disabled.
- Disposition: **design and persistence authored; execution deliberately blocked; tests authored but not executed**. No correction is to be run on actual Budget Surplus entries.

### Stack and branch policy
- PR #77 → #78 is a newer isolated architecture/finance stack; PR #81 targets `main`. None is automatically part of `fix/commission-reserve-terminal-states`.
- Do not merge or rebase these stacks into the working branch merely to make branch counts converge. First reconcile their base commits, file overlap, migration ordering and owner-approved policy dependencies.
- The current commission rule remains 2.5% of gross sale value. This review makes no commission, historical order snapshot, reserve, payout or production-policy change.
