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

## PR #77 / #78 dependency and migration reconciliation — 2026-11-22

### Exact-head CI observations
- PR #77 head `2791095be13d2f94994018b1346568a402388fed`: CircleCI `ci/circleci: verify` = **success**.
- PR #78 head `ec21994d98d46d41bee28e0307a76e7c0fbe1428`: CircleCI `ci/circleci: verify` = **success**.
- PR #76 head `ae23c314d8c64e82fe089fff0dd3b480ca22121f`, which is PR #77's base branch/head: CircleCI `ci/circleci: verify` = **failure**. PR #77's own green check does not erase the base-stack failure or establish that the whole dependency stack is mergeable.
- The active branch's inventory update commit `41b89d0a73af37f619ffb7626b036e91eeb7edc8` also reached CircleCI **success** on its exact SHA.

### PR #77 and PR #78 are divergent, overlapping branches
- PR #77 head and PR #78 head have common merge base `4eea8fda4e8c42ca154cc49d77ff56d7dbdeec59`; they are not ancestor/descendant of one another.
- Relative to that merge base, the PR #77 line has 1,143 commits and the PR #78 line has 155 commits. The current heads are divergent.
- Five changed paths overlap: `docs/ARCHITECTURE-EXECUTION-ORDER.md`, `docs/EXECUTION-REGISTER.md`, `scripts/test-d1-local.sh`, `src/lib/api/commerce.functions.ts`, and `src/routes/dashboard.tsx`.
- The versions of `src/lib/api/commerce.functions.ts` and `src/routes/dashboard.tsx` differ materially. PR #78's copies are based on the older common ancestor and do not contain the later PR #77 changes. This is a real integration/reconciliation requirement, not proof that either isolated head is defective.
- Disposition: keep both drafts unmerged. A future integration must replay/reconcile the #78 feature against the current #77 source, resolve all five overlaps, preserve the #77 identity/admission and financial read-model changes, then rerun exact-head CI on the resulting candidate. Do not bulk-copy files or merge the stale #78 branch as-is.

### Migration inventory delta and prefix collisions
- PR #77 exact-head tree contains **241** numbered SQL migrations. PR #78 exact-head tree contains **217**.
- PR #78 contains migrations `0209_budget_surplus_linked_correction_ledger.sql` and `0210_ai_service_principal_delegation_foundation.sql`; these two files are absent from PR #77's current tree. PR #77 instead contains migrations `0211` through `0235` (with gaps in that range). This makes the migration sequence and intended dependency chain a required explicit integration check.
- PR #77 adds two new duplicate-prefix groups:
  - `0221_canonical_identity_duplicate_financial_impact_inventory.sql` and `0221_stockout_route_chain_membership_restock_epochs.sql`
  - `0222_confirmed_duplicate_association_financial_hold.sql` and `0222_stockout_route_attempts_scoped_to_restock_epoch.sql`
- The branch's migration-order contract test compares lexical SQLite fixture order to Wrangler's numeric-prefix-plus-lexical-tie order. That protects ordering equivalence, but it does not by itself prove semantic independence, foreign-key readiness, trigger composition or full D1 replay success for each newly paired migration.
- The earlier duplicate-prefix groups remain present. Do not renumber historical migrations. The two new groups require a targeted DDL interaction review and exact full-chain D1 evidence before integration.

### Budget Surplus correction boundary — PR #78
- Exact-head CircleCI is green, but this is not authorization to use the correction workflow on live entries.
- The SQL guards enforce source matching, independent approver/requester, separate executor, and separate auditor. The server workflow additionally checks the configured owner identity for approval and configured executor identity for execution.
- The draft itself states that public execution/audit RPCs remain fail-closed pending an authenticated accounting service principal and persisted revocable delegation. Keep that boundary intact. No actual Budget Surplus entry is to be corrected, offset or transferred.
- Before any activation: reconcile the service-principal foundation with the current #77 branch, prove owner-only credential issuance/revocation and mission/requester binding, and bind executor/auditor operations to separately authenticated principals with revocation/expiry and lost-ack tests.

### Current disposition
- PR #77: isolated architecture/identity workstream; exact-head CI success; base PR #76 still failing; migration semantic review remains open.
- PR #78: isolated finance/identity workstream; exact-head CI success; divergent and overlapping with #77; execution remains deliberately disabled.
- PR #81: separate stockout rebuild test-provenance gate remains open as recorded above.
- No PR was merged, closed, retargeted, rebased or cherry-picked. No production schema/data, commission policy, ledger, reserve, payout, deployment or public release was changed.

### Follow-up source review of PR #77's new 0221/0222 migration pairs
- Inspected all four SQL files directly. The two 0221 files create/alter different objects (the identity financial-impact view versus stockout route-chain/epoch schema and guards); the two 0222 files add different trigger families (Association duplicate-identity holds versus stockout route-attempt rebuild/epoch schema). No same-name DDL object collision was visible in these four files.
- The stockout 0222 rebuild references canonical identity tables introduced by the 0212+ identity workstream, which are earlier in the migration sequence. The Association 0222 guards also reference the canonical identity duplicate-candidate records introduced earlier. This is consistent with the current numeric/lexical order.
- This is a source-level dependency and object-name inspection only. It is not a complete semantic SQL review and does not replace the exact-head CI/D1 replay. No renumbering is justified by these two duplicate-prefix groups alone.

### Final exact-head verification for this audit update
- Commit `4d7a9cb772f1dce95731a1f0233491b481da6d43` is the current head of `fix/commission-reserve-terminal-states`.
- Its exact `ci/circleci: verify` status transitioned from pending to **success**. This commit changes only this audit document; it does not execute or prove the isolated PR #77/#78 feature branches.

## PR #81 — definitive fixture/schema mismatch confirmation — 2026-11-22

A second, line-level pass confirms the test-provenance issue is structural, not merely an absent log artifact:

- At PR #81 head `3b5a6cdaceff8fb265bfec4b10faf3e1243d9136`, the tracked numbered migration directory contains exactly four files: `0001_init.sql` through `0004_storefront_taxonomy_feedback.sql`.
- `tests/stockout-referral-routes-migration.test.ts:createDatabase()` (lines 7–23) reads only `../migrations/`, filters numbered SQL files there, and executes only those files. It does not load migrations from another path or construct a separate schema fixture.
- Immediately after the migration loop, the helper inserts into `canonical_product_identities` at lines 45–58, then inserts product rows with canonical identity columns, and creates fulfilled commission allocations and stockout route rows. None of the four tracked migration files creates `canonical_product_identities`, stockout route/evidence tables, or the later commission-allocation schema.
- The test command is explicitly `bun test tests/*.test.ts` in `package.json`; CircleCI invokes it through `bun run test --reporter=junit ...`. The named test file matches that glob. No `bunfig.toml` test exclusion or matching `.gitignore` exclusion was found.
- Therefore, if the reported CircleCI pipeline executed the repository's declared test command against the exact PR #81 tree, this fixture cannot successfully initialize its database. The green CircleCI status is inconsistent with the checked-in test/schema inputs and cannot be accepted as evidence that this regression test passed. The status may reflect a pipeline/config/source mismatch or test execution that was not actually performed; the available GitHub status does not expose enough job output to choose between those explanations.

**Required resolution before PR #81 can be considered verified:**
1. Identify the authoritative schema/migration source intended for the test and make the fixture consume it deterministically.
2. Ensure the PR base includes the exact stockout/canonical identity migration history required by the fixture, or provide a separately versioned self-contained schema fixture with an explicit parity check against production migrations.
3. Capture CircleCI's test step output and JUnit artifact; assert that this exact test is discovered and reports a pass on the exact resulting SHA.
4. Add the horizontal entitlement and transaction-referral reward rows and settlement proof-guard assertions only after the fixture is valid.
5. Run the full migration replay against the intended D1-compatible SQLite engine; Bun's in-memory SQLite rebuild test alone is not hosted D1 evidence.

Disposition is upgraded from **test-provenance blocked** to **fixture structurally invalid on the PR's declared base**. PR #81 remains Draft and must not be merged or cited as proof of populated route/evidence preservation. No source or PR branch was changed during this review.

### Attribution correction — the mismatch predates PR #81
- Compared the exact PR #81 base `0214b93d5c1311b72c0d97c5f629c8df5416187e` with head `3b5a6cdaceff8fb265bfec4b10faf3e1243d9136`.
- The first 155 lines, including the entire `createDatabase()` migration loader and fixture setup, are byte-identical between base and head. The test file already existed at 3,160 lines on base; PR #81 only adds 34 net lines to the rebuild test.
- Both base and head have the same `bun test tests/*.test.ts` script and the same four numbered migrations.
- Therefore the structural schema/fixture mismatch is a **pre-existing main-branch test-suite integrity issue exposed by PR #81**, not a regression introduced by its 34-line change. Do not assign blame to PR #81 for the baseline mismatch. The correct remediation is to reconcile the main-branch test/migration source of truth (or select the correct architecture base) before treating any test green on that base as reliable.
