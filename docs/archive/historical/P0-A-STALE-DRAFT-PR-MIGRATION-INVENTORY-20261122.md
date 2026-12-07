> **ARCHIVED — 2026-12-07.** Historical PR/migration snapshot; current PR and migration inventories supersede its branch counts.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

> **Historical PR/migration snapshot — 2026-11-24:** This audit remains evidence for the PRs and migrations it inspected on 2026-11-22. It is not the current branch graph or an instruction to retarget/close PRs. Use REPOSITORY-INVENTORY-AND-RECONCILIATION.md for the current exact-head inventory and ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md for active ordering. Revalidate each branch/PR before acting; preserve the original findings below.

---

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

## Referral settlement / partial-reversal stack audit — 2026-11-22

### PR #72 — partial reversal foundation
- Head: `ecf899708af53f78ceb8d01b1d982aa6977102fe`; base: `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4`; Draft/open; GitHub reports `mergeable=false`, `mergeable_state=dirty`.
- Exact-head CircleCI `ci/circleci: verify` = **failure**. GitHub status description points to CircleCI failure report `0d0795b8-2851-45b9-aac3-085421d30801`; detailed job output is not available through the connected GitHub status response, so the failing step is not inferred.
- The new `src/lib/commerce/partial-ledger-reversal.ts` is a pure exact-decimal/BigInt validator. Its own module contract states it does not persist, authorize or settle reversals. The SQL prototype uses synthetic `reserve_sources` tables, not production `commission_reserves`.
- The branch's own reserve audit records the production blockers: `commission_reserves` lacks source-time currency precision/definition provenance, and gross referral reserves may already be consumed by committed or pending 0122/0123 reclassification. A generic reversal cannot safely be layered over the gross source without a unified source-consumption contract.
- Migration 0157 adds a fail-closed guard against reversing only the TAHAWY half of Association while its minor-unit projection remains uncompensated. Migration 0156 likewise blocks unreviewed terminal transitions for referral and component-accrual sources. These are protective constraints, not an executable reversal workflow.
- Migration 0150 rebuilds `transaction_referral_rewards` to allow a NULL terminal target. Static inspection found its seven temporarily dropped cross-table guards/views recreated later in the same migration. This source inspection does not replace a full migration replay or D1 proof.
- Migration 0005's old fixed 1% CHECK is removed in the branch and replaced by versioned-rate enforcement; migration 0151 binds new 50/20/20/10 allocations to 250bp. The retained 100bp identity is historical-source compatibility only, not the new-sale writer path. The active launch-policy document also states the 1%→2.5% change is forward-only because no qualifying historical sales occurred; the old restatement scenario is superseded and must not be executed.
- Disposition: **keep PR #72 blocked**. Resolve the exact CircleCI failure, reconcile the dirty base, and complete source-family provenance/net-consumption/authorization/readback before considering any production reversal. No live reserve, Association reward, TAHAWY balance or payout may be changed.

### PR #71 — superseded predecessor
- PR #71 is explicitly titled `[Superseded Draft]` and proposes the earlier partial-reversal validation foundation. PR #72 is the later integration candidate. Do not merge PR #71 independently or revive its older base.

### PRs #67–#70 — referral settlement writer chain
- Exact-head CircleCI statuses currently reported: PR #67 **success**, #68 **success**, #69 **success**, #70 **success**. These are isolated branch checks, not approval to merge the stack or release held funds.
- The branches form a dependency chain: #67 writer foundation → #68 atomic execution boundary → #69 250bp writer integration → #70 fulfillment-triggered settlement. PR #72 is based on the #70 workstream, not on the active `fix/commission-reserve-terminal-states` branch.
- Keep settlement execution held/fail-closed until the complete chain is reconciled against the active branch and its owner-approved role, attribution, source, idempotency, lost-ack, and independent-audit gates. Green checks on isolated heads do not prove the full stack or hosted D1 behavior.
- No settlement, reserve release, payout, commission-policy change, merge, rebase, retarget or deployment was performed by this audit.

## Cross-workstream migration namespace collision matrix — 2026-11-22

Compared the numbered migration filenames at the exact heads of PR #75, #77, #78 and the active branch. Counts below include only prefixes where the branches use different migration filenames; shared identical historical files are excluded.

| Branch pair | Distinct conflicting prefixes |
|---|---:|
| PR #75 AI ecosystem ↔ PR #77 architecture/identity | 18 |
| PR #75 AI ecosystem ↔ PR #78 Budget Surplus correction | 4 |
| PR #75 AI ecosystem ↔ active execution branch | 75 |
| PR #77 architecture/identity ↔ active execution branch | 81 |
| PR #78 Budget Surplus correction ↔ active execution branch | 59 |
| PR #77 ↔ PR #78 | 0 |

### Exact collision groups
- PR #75 ↔ PR #77: `0207`, `0208`, and `0211`–`0226`. These are different SQL files for AI mission runtime versus canonical product identity/duplicate review/stockout/Association evidence.
- PR #75 ↔ PR #78: `0207`–`0210`. The AI mission branch uses these for policy/mission persistence; the #78 branch uses them for execution-plan controls, Budget Surplus correction and AI service-principal delegation.
- PR #75 ↔ active branch: 75 distinct prefixes, including `0134`–`0136`, `0153`–`0168`, `0170`–`0185`, and much of `0186`–`0226`.
- PR #77 ↔ active branch: 81 distinct prefixes, including `0134`–`0136`, `0153`–`0184`, and `0185`–`0235`.
- PR #78 ↔ active branch: 59 distinct prefixes, including `0134`–`0136`, `0153`–`0184`, and `0185`–`0210`.
- PR #77 and #78 use the same migration filenames at shared numbered prefixes; #78 adds its 0209/0210 work after the #77 line, so no distinct prefix collision was found between those two exact heads.

### Stack and CI gate
- PR #74 (PDSE parent) is based on PR #72 and has exact-head CircleCI **failure**.
- PR #75 (AI ecosystem child) is based on PR #74 and has exact-head CircleCI **success**. The green child status does not establish that the failing parent stack is healthy.
- PR #72 is itself CircleCI **failure** and reports a dirty/non-mergeable state.
- PR #75 is a large workstream (233 numbered migrations at its exact head) and is not a safe independent cherry-pick into the active branch.
- These are migration namespace conflicts across divergent branches. They do not prove each migration is individually defective, and they do not justify renumbering historical migrations in place. Any future consolidation requires a single ordered migration plan, full SQL dependency review, deterministic lexical replay, duplicate-prefix object/trigger review, and exact-head D1/CI evidence.
- Disposition: PR #74/#75 remain isolated Draft architecture/AI work; do not merge, rebase, cherry-pick, or combine their migration files into the active branch in bulk. Preserve all branch heads until the owner-approved integration plan is prepared.

### Exact-head verification after the cross-workstream collision audit
- Commit `a6ec75f5ecf264abc0bf2179de99dae0ae99172d` is the current head of `fix/commission-reserve-terminal-states`.
- CircleCI `ci/circleci: verify` completed **success** on that exact SHA. This verifies the documentation-only audit update on the active branch; it does not validate the isolated PR #72/#74/#75/#77/#78 feature stacks or resolve their migration collisions.

### Per-branch migration inventory cross-check
- PR #75: 233 numbered SQL files, 223 unique prefixes, highest prefix 0226; nine duplicate-prefix groups. In addition to inherited duplicates, its own new groups include 0201 (AI action manifest / completed-read output) and 0202 (AI exact evidence / stockout three-sales guard).
- PR #77: 241 numbered SQL files, 229 unique prefixes, highest prefix 0235; eleven duplicate-prefix groups, including newly introduced 0221 and 0222 pairs documented above.
- PR #78: 217 numbered SQL files, 207 unique prefixes, highest prefix 0210; nine duplicate-prefix groups, all observed groups inherited from its base history.
- Active branch: 258 numbered SQL files, 250 unique prefixes, highest prefix 0269; seven duplicate-prefix groups (six inherited groups plus the two-file 0268 pair, which count as one duplicate group).
- This inventory confirms that migration numbering is branch-local across the divergent workstreams. Do not infer that a file is absent from the project simply because it is absent from one branch; use the selected integration lineage and exact commit tree as the source of truth.

## PR #77 / #78 shared-source reconciliation — file-level disposition — 2026-11-22

The five overlapping paths were re-opened at both exact PR heads. This pass identifies additive ownership rather than treating either branch as a wholesale replacement.

| Shared path | PR #77 head | PR #78 head | Safe reconciliation direction |
|---|---|---|---|
| `src/lib/api/commerce.functions.ts` | 4,064 lines; includes newer canonical-identity duplicate-case/reviewer/impact-queue/disposition endpoints and later commerce/route work | 3,117 lines; includes four Budget Surplus correction server functions absent from #77 | Keep #77 as the newer core baseline; port the four correction capabilities only after revalidating their authorization/fail-closed contracts and resolving their migration prerequisites. Never replace #77 wholesale with #78. |
| `src/routes/dashboard.tsx` | 872 lines; newer stockout route/inventory dashboard; no correction UI | 860 lines; adds correction-source loading, request handler, and correction section | Preserve #77 dashboard and graft the correction section/state/handler as a bounded feature only after server APIs are integrated. Do not use the older #78 dashboard as a replacement. |
| `scripts/test-d1-local.sh` | 436 lines; includes AI execution-plan schema/trigger/content/resource/cycle checks | 455 lines; includes those AI checks plus Budget Surplus correction tables/triggers/effective-view assertions | Build a deliberate union of independent smoke checks after migration consolidation. Do not overwrite either script wholesale; ensure all referenced objects exist at the selected lineage. |
| `docs/ARCHITECTURE-EXECUTION-ORDER.md` | 1,617 lines; current reset explicitly prioritizes Phase A/B/core authorization and data ownership before AI DAG/UI expansion | 1,593 lines; older/alternate execution record with correction workstream evidence | Retain #77's controlling priority reset; transplant only missing dated evidence from #78 without reviving superseded priorities or deleting historical decision records. |
| `docs/EXECUTION-REGISTER.md` | Newer 4,000+ line source register including current core, identity, inventory and financial traces | Older register with additional Budget Surplus correction design/evidence | Reconcile entry-by-entry by date/source and preserve unique correction evidence; do not replace the newer register with the shorter snapshot. |

### Specific findings
- PR #78 exposes these four server capabilities absent from PR #77's commerce module: `getMyBudgetSurplusCorrectionSources`, `getBudgetSurplusCorrectionWorklist`, `requestBudgetSurplusCorrectionServer`, `decideBudgetSurplusCorrectionServer`, `executeBudgetSurplusCorrectionServer`, and `auditBudgetSurplusCorrectionServer` (six exports; the four latter are write/decision/execution/audit boundaries). Their associated correction schema is in migrations 0209/0210 on the #78 line and is absent from #77.
- PR #78's UI currently exposes only the request side to the merchant dashboard. Approval, execution and audit are separate server boundaries and must remain fail-closed until the authenticated service-principal/delegation model is complete. No live correction should be enabled by simply porting UI or APIs.
- The D1 smoke scripts are additive: #77's AI control-plane checks appear in #78 too; #78 adds correction-specific schema/view assertions. This is evidence that the script can be reconciled by union, not a reason to choose the shorter script.
- The current #77 dashboard and commerce source are later snapshots. A blind #78 file replacement would discard newer canonical identity and stockout-route behavior. Conversely, ignoring #78 entirely would omit the correction feature and its persistence evidence.
- PR #77 and #78 migration prefixes were identical by filename at their common history, and #78's 0209/0210 additions are not present in #77. This is a missing dependency/workstream, not a same-prefix filename collision between those two heads.
- No file was copied, no PR changed, and no server or financial behavior was activated. This is a static reconciliation plan only.

**Next integration gate:** first select the canonical branch ancestry and ordered migration source; then integrate 0209/0210 with semantic dependency checks, port correction server contracts with fail-closed identity checks, add dashboard request-only UI, union the local D1 smoke assertions, and run exact-head full tests plus a clean D1 migration-ledger replay. Preserve the no-payout/no-live-correction boundary throughout.

### PR #78 correction/delegation migration dependency detail
- The #78 line contains the shared AI task foundation through 0208, followed by 0209 (Budget Surplus correction ledger) and 0210 (service-principal/delegation persistence).
- PR #77 contains the same 0200–0208 migration filenames and then continues with 0211–0235 identity/stockout/product governance work. Thus 0209/0210 are a missing middle segment in #77's current migration history, not a new competing 0209/0210 already present there.
- Migration 0209's correction request binds exact original Budget Surplus entry, allocation, fulfilled order, merchant requester, amount and currency; approval requires a distinct approver; reversal entry requires a distinct executor; audit requires a fourth distinct actor and sequential append-only evidence. The balance-facing view offsets the source only after a verified audit. This is a strong fail-closed accounting protocol, but only future readers that consume `budget_surplus_effective_entries` will reflect verified reversals; the existing ledger reader must not be assumed to use it.
- Migration 0210 persists principal, status, credential digest, revocation, delegation grant and revocation records. It explicitly does not provide a credential verifier, dispatcher, execution lease or executable capability. The API worklist remains disabled; execution and audit RPCs return `execution_disabled`. Therefore this migration alone does not authorize the accounting agent or activate corrections.
- The safe candidate order is: shared AI task migrations 0200–0208 → 0209 correction ledger → 0210 persisted delegation foundation → PR #77 identity/stockout/product migrations 0211 onward. This is a proposed branch-local order only; the full replay must still prove no hidden dependencies or duplicate-prefix trigger interactions.
- Before any correction UI is treated as live, inspect all owner/dashboard aggregate queries and verify whether they read the effective-entry view or raw `budget_surplus_entries`; otherwise the source can remain visible in totals after a verified reversal. No correction request, approval, reversal or audit was written to live data.

### Budget Surplus correction read-model and test evidence cross-check
- The #78 owner ledger query computes totals from `budget_surplus_effective_entries`, so a reversal enters the aggregate only after the verified-audit projection permits it. The detail list separately joins the original source to its correction entry and latest audit decision, preserving source traceability.
- Merchant correction-source listing is restricted to the authenticated merchant's own fulfilled-order entries and excludes sources with an active request or an existing correction entry.
- The correction test file has focused coverage for full-amount reversal, exact source matching, self-approval rejection, execution-before-approval rejection, independent executor/auditor identities, owner-only approval, lost-ack recovery, idempotency, and exception audit followed by independent re-audit. This is source inspection of the test cases; it is not a new local test run.
- An exception audit remains immutable and does not affect the effective balance; a later independent re-audit controls the projection. The existing correction entry remains unique per original source, so an exception is a governed review state rather than an invitation to create a second reversal row.
- This read-model cross-check resolves the specific concern that owner aggregate totals might continue summing raw original entries after a verified reversal. It does not prove the feature is deployed or that the full #78 stack is integrated into the active branch.

### PR #81 / main-branch test-suite provenance — second fixture cross-check — 2026-11-22

A repository-wide check of the exact PR #81 tree extends the earlier fixture finding:

- The tracked tests/ directory at PR #81 head contains exactly two test files: stockout-referral-routes-migration.test.ts and stockout-route-epoch-rebuild-ddl-prototype.test.ts.
- Both test files independently enumerate and execute only numbered SQL files from ../migrations/; neither imports a generated schema fixture or loads a second migration directory.
- The second file's createMigrationDatabase() is at lines 34–47. Its first test immediately asserts that all ten stockout route-graph tables exist (lines 49–57), then inspects their foreign keys and DDL. Those route-graph tables are absent from all four tracked migrations on this PR base.
- The first file also calls its migration loader before its earliest route-domain test, which inserts into product_inventory_restock_events; that table is absent from each of migrations 0001–0004. The same four migrations also lack canonical_product_identities, commission_allocations, stockout_referral_routes, and the route fulfillment evidence tables used later in that file.
- package.json defines "test": "bun test tests/*.test.ts". The checked-in CircleCI config invokes bun run test --reporter=junit --reporter-outfile=./test-results/junit.xml. Both test files therefore match the declared test glob. No test exclusion is declared in bunfig.toml.
- The exact PR #81 head 3b5a6cdaceff8fb265bfec4b10faf3e1243d9136 has CircleCI status ci/circleci: verify = success, but GitHub exposes no check-runs and the status response does not include the CircleCI test-step log or JUnit artifact. The CircleCI job page could not be retrieved through the available read interface.

Conclusion: the discrepancy is not isolated to the newly expanded populated-rebuild test. Both test files in the PR's declared test suite expect a stockout schema that the PR's own base migration directory does not create. If CircleCI ran the checked-in test command against this exact tree, the route fixtures cannot be initialized as written. The green status is therefore not usable as test-execution evidence until the CircleCI test output/JUnit report is obtained and reconciled with the exact source tree. This does not establish whether CircleCI skipped the test step, used a different source/configuration, or reported a stale/mis-associated result; no such cause is inferred.

Remediation boundary: this is a pre-existing main-branch test-suite/schema-lineage defect, not a PR #81 production-code regression. Select the intended canonical migration lineage or create an explicit, versioned self-contained test schema with a parity check; then run both test files and capture exact-SHA test discovery plus JUnit results. Do not retarget PR #81, alter production migrations, or treat its green status as proof without owner-approved branch selection and the missing CI evidence.

### PR #81 fixture initialization failure order — exact first missing dependency — 2026-11-22

A closer read of the first test file's full initializer establishes an even earlier failure point than the route-table assertions:

- `createDatabase()` (lines 7–23) executes only numbered files in the PR's `migrations/` directory, then inserts four users (lines 25–43).
- Its next operation inserts into `canonical_product_identities` (lines 45–58). None of migrations 0001–0004 creates that table. The migration files create only the initial `items` table, users/sessions/products/orders/order_events, rate_limits, and public_messages; no canonical identity or stockout route schema is present.
- The initializer later also inserts into `commission_allocations` (lines 139–150), which is likewise absent. Route helper operations then depend on `stockout_referral_routes` and related schema.
- Therefore, for the exact checked-in fixture and migrations, the first test file cannot finish constructing its database: the first missing-table operation is the `INSERT INTO canonical_product_identities`, before its first `test()` body can reach the intended assertions. Separately, the DDL prototype test fails its explicit ten-table presence assertion after applying the same migration set.

This strengthens the source-level finding: the two tracked tests are not merely missing one optional table or a late test fixture. Their database bootstrap is incompatible with the four-file migration lineage at PR #81's base. No local Bun test execution was performed in this audit, and the CircleCI job log/JUnit remains inaccessible without CircleCI sign-in; consequently this is a deterministic static incompatibility finding, not a claim that a live CI run was reproduced. The green CircleCI status remains unexplained pending its test-step evidence.

### PR #81 change-scope reconciliation — 2026-11-22

GitHub's exact base-to-head comparison confirms PR #81 is three commits ahead of base and changes exactly one file: `tests/stockout-referral-routes-migration.test.ts` (+36/-2). It adds fulfilled order/allocation/route-fulfillment evidence to the populated DDL rebuild fixture and reorders the route notification transition before the legacy-hop link insertion. It does not add or modify any migration, fixture schema, test bootstrap helper, package test command, or CircleCI configuration.

This confirms the review boundary: PR #81 is a test-only extension on a base whose tracked migrations do not satisfy the pre-existing test bootstrap. Its intended evidence-preservation assertions cannot be treated as executable validation until the shared fixture/schema lineage mismatch is resolved. The PR's single-file scope does not itself alter production runtime or finance behavior. Keep it draft/blocked pending the independent test bootstrap repair and exact-SHA JUnit evidence.

### PR #81 populated rebuild test — scope of the evidence it actually proves — 2026-11-22

Static inspection of the added test body (lines 3022–3193) identifies a second limitation independent of the bootstrap mismatch:

- The test reads the current table SQL from `sqlite_master`, snapshots rows for ten hard-coded route-graph tables, and snapshots indexes/triggers whose `tbl_name` belongs to those same ten tables.
- It then manually executes `DROP TABLE` in a hard-coded child-first order, recreates those tables from the just-captured DDL in reverse order, reinserts the captured rows, recreates the captured indexes/triggers, and checks row equality plus `PRAGMA foreign_key_check`.
- It separately checks that one order snapshot, one legacy hop link, one order row, and one commission allocation survive. `orders` and `commission_allocations` themselves are not dropped/rebuilt; their rows are only compared before and after the route-graph rebuild.
- The test does not invoke a checked-in production rebuild migration, migration runner, D1 export/import, or Cloudflare D1 runtime. The PR changes no migration or rebuild script. It is an in-memory Bun SQLite DDL round-trip simulation using the schema already present in the test database.
- It does not snapshot/recreate views or triggers attached to tables outside the ten-table graph, nor does it validate a real populated database backup/restore. Those are outside the demonstrated test scope and should not be inferred as covered.

**Evidence classification:** if its fixture were made executable, this test could support the narrow claim that the selected route-graph table DDL, rows, table-owned indexes/triggers, and listed linked records survive this manually scripted SQLite round-trip. It would not by itself prove a production D1 migration/rebuild is safe or that all dependent schema objects/data are preserved. Keep a real D1 migration replay and populated fixture as a separate release gate.

### Active-branch restock-cycle eligibility reconciliation — 2026-11-22

The active execution branch (`fix/commission-reserve-terminal-states`) contains a newer episode-based model that is not present in PR #81's old `main` base:

- Migration 0162 creates `merchant_product_stockout_episodes` keyed by merchant + canonical product, with a sequential episode number and a partial unique index allowing only one open episode. Only an immutable, stock-verified merchant restock event closes an episode; the next genuine depletion opens the next episode number. Cancellation-style stock restoration does not close the episode.
- Migration 0163 persists horizontal eligibility decisions and gives each episode its own 1–3 entitlement sequence through `UNIQUE(stockout_episode_id, entitlement_sequence)`. Migration 0164 validates the current episode and counts prior eligible decisions in that same episode before accepting another decision.
- The active tests verify that explicit restock closes episode 1, a later depletion opens episode 2, and the eligibility helper can reactivate when the new episode counter is zero. The DB guard ties each decision to the persisted active episode, so the reset is not solely caller-controlled.

**Important policy boundary still requiring an explicit interpretation:** the older stockout route edge table from migration 0108 still caps `attempt_no` at 1–3 and has `UNIQUE(original_product_id, attempt_no)`; migration 0109 counts all prior routes for that product, without scoping by stockout episode. `stockout_referral_routes` has no episode ID. Thus the active branch clearly resets the *per-merchant horizontal entitlement allowance* on verified restock, but does not reset the *number of distinct route edges* for the same original product. This may be intentional if the three-route cap is lifetime per listing, or a gap if the three-reroute limit is meant to restart for each new stockout episode. No code or schema change was made. Keep the two counters distinct and do not silently infer that one resets the other.

PR #81's base (`main`) lacks migrations 0162–0164 and therefore does not test this active-branch episode model. Its global-root route assertions must not be used as evidence about the newer episode-based eligibility implementation.

### Active 2.5% commission enforcement cross-check — 2026-11-22

Read-only inspection of the active branch confirms the current new-allocation path is 250 basis points of gross eligible sale value:

- `src/lib/commerce/commission-allocation.ts` defines `COMMISSION_RATE_BASIS_POINTS = 250` and rule version `commission-rate-v2-250bp`; the calculator applies it to gross sale value using integer minor units and BigInt arithmetic.
- The active split helper is the approved 50/20/20/10 allocation and conserves every minor unit.
- Migration 0133 preserves existing rows under the legacy 100bp version, but its database triggers reject every new allocation unless it uses `commission-split-v2-50-20-20-10`; a second trigger rejects that active split unless its rate version is `commission-rate-v2-250bp`. Omitting the rate version falls back to the legacy default and is rejected for a new active allocation.
- `commission-rate-version-migration.test.ts` explicitly checks preservation of immutable legacy 1% source facts, acceptance of new 2.5% allocations, rejection of a 1% rate with the active split, and immutability of saved financial facts.
- `commission-restatement-preview.ts` is a pure preview calculation; it does not itself write or restate ledger rows.

**Interpretation:** the 100bp identifier remains only as a compatibility representation for pre-existing historical rows and migration provenance; it is not accepted for new allocations. Historical migration files and immutable financial snapshots must not be rewritten merely to erase legacy identifiers. Given the user's confirmation that no sales have occurred, there should be no actual legacy 1% transaction rows to restate. No financial data or policy was changed during this audit.
