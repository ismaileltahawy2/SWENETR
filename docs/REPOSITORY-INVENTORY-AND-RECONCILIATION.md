# Current repository and integration snapshot — 2026-12-12

**Audited repository:** `ismaileltahawy2/SWENETR`  
**Working review line:** `integration/issue-202-218-architecture-20261203`  
**Exact source/tree snapshot reviewed:** `3fd11da15f8335962c788e02ee1e299731e10f86`  
**Active integration review:** PR #238, Draft/open/unmerged at this checkpoint; base `fix/shared-commission-payer-split-20261124`.  
**Review disposition:** repository-wide static review is still in progress against this exact tree. Nine explicit no-test job guards are active across all seven GitHub Actions workflows. No tests, lint, typecheck, build, D1, Worker, HTTP/RPC or Android verification may run until the static review is explicitly closed. Earlier workflow failures/skips remain evidence only and are not acceptance.

> Counts below are Git tree facts at the exact SHA above, not runtime coverage or completion. Historical snapshots below are retained as dated provenance and are not current branch status.

## Current review checkpoint — 2026-12-12

- Exact tree HEAD: `3fd11da15f8335962c788e02ee1e299731e10f86`; 1,874 recursive paths (1,736 files, 138 directories), non-truncated.
- Current inventory: 371 active numbered SQL migrations through 0386; 304 files in `tests/` (302 `.test.ts` files); 396 in `src/`; 427 in `packages/`; 18 in `scripts/`; 7 GitHub Actions workflow files.
- Nine no-test guards are active across the seven workflows. The last earlier source workflow failed at the adaptation contract due to a scanner false positive on a test that inspects the compatibility facade export surface; that scanner was corrected before the guard was reinstated. The Android ARM64 run failed during Bun package download (curl exit 56) before dependency installation, checks or tests. These are environment/harness observations, not product test results.
- PR #238 remains Draft/open/unmerged; base is `fix/shared-commission-payer-split-20261124`. No D1, production, finance or deployment action is authorized.
- The static review is not closed. This document is a live inventory checkpoint, not a final audit certificate.

## Exact repository inventory

| Measure | 2026-12-12 observed value |
|---|---:|
| Recursive tree paths | 1,874 |
| Files | 1,736 |
| Directories | 138 |
| Numbered active SQL migrations | 371 |
| Migration directory entries | 372 (371 active numbered SQL files plus the archived 0300 artifact) |
| Highest active migration prefix | 0386 |
| Test-directory files | 305 |
| Files matching `tests/**/*.test.ts` | 303 |
| Markdown files under `docs/` | 177 |
| Files under `src/` | 396 |
| Files under `packages/` | 427 |
| Files under `scripts/` | 18 |
| Files under `public/` | 12 |
| GitHub Actions workflow files | 7 |

### Code and package layout

- `src/`: 396 files. The reviewed PR diff changes 93 source files across agent control-plane, API, commerce, bindings and storefront/account/dashboard/developer routes.
- `tests/`: 302 `.test.ts` specifications plus two other test-directory files. The reviewed PR diff changes 161 `.test.ts` specifications and one helper. Their local source imports were statically resolved against the exact repository tree.
- `packages/`: 427 files across the private workspace packages `fnf`, `fnf-react`, `quanta` and `app-landing`. These are vendored/pinned workspace source, not SWENETR-owned business-domain modules.
- `scripts/`: 18 scripts. The PR diff changes six verification/adaptation scripts, including local D1, interruption rollback, backup/restore, HTTP/RPC and server-function transport.
- `.github/workflows/`: seven workflow files. All seven contain nine explicit `[NO-TESTS-HOLD]` job guards in total. The guards are currently active and must remain active until the user authorizes the verification phase after the static audit. CircleCI is configured to exclude this integration branch, so a green CircleCI status context is not accepted as this branch's test result.

### PR #238 changed-path inventory

The PR patch lists 462 changed paths. Breakdown by top-level directory:

- `.circleci`: 1
- `.github`: 7
- `[root]`: 5
- `docs`: 90
- `migrations`: 98
- `scripts`: 6
- `src`: 93
- `tests`: 162

The migration portion contains 98 migration files; the source portion contains 93 files; the test portion contains 161 `.test.ts` files and 1 helper/fixture file; the scripts portion contains six files. This diff count is distinct from the current tree counts above.

### Migration-lineage flags

The active numeric-prefix inventory contains these repeated groups: `0116 ×2`, `0117 ×2`, `0118 ×3`, `0119 ×2`, `0122 ×2`, `0123 ×2`, `0218 ×2`, `0268 ×2`.

Missing numeric prefixes are historical gaps, not automatic defects or permission to renumber: `0054`, `0137–0152`, `0169`, `0174`, `0292`, `0300`, `0304`, `0306` and `0319`. Preserve full filenames and lexical order. The archived 0300 artifact remains outside the active migration glob.

The current tree contains 371 active numbered migrations through 0386, plus the archived 0300 artifact.

- **Migration 0378 correction:** static review found a `BEFORE INSERT` trigger targeting `identity_review_events`, a table absent from the active migration chain and unused by the current identity API. The existing test had created that table as synthetic fixture state, masking the unresolved dependency. Removed the orphan trigger and removed the synthetic table from the SQLite fixture; the actual `canonical_product_identity_events` replacement guard and its REPLACE regression remain. Source migration commit `3b8fbe08c05aad21271acd1e34523e18e191bea0`; corrected test commit `3fd11da15f8335962c788e02ee1e299731e10f86`. The SQLite tests have **not** been executed because the repository-wide verification hold remains active. Migration 0386 uses null-safe `IS NOT` comparisons for every required JSON snapshot field, with a missing-field rejection case. Route/eligibility readers now require successful D1 result envelopes and have regression cases for failed reads returning empty rows. These source/test changes remain unexecuted. The V4 read-only audit now also fails closed on positively identified referral journal rows whose unit-domain discriminator is outside the two supported domains; a regression assertion was added. This source/test change remains unexecuted. All eight repeated-prefix groups were enumerated; targeted source review confirmed the known ordered replacements at 0118/0119 and 0218/0218_z, while the remaining duplicate groups were checked for overlapping trigger/table/index names. The 0352–0354 forward sequence preserves non-allocating payer projection, partial-cancellation compatibility and guest-claim supersession state; 0355–0361 extend guest-claim delivery/fulfillment guards; 0362–0386 extend stockout-origin locking, terminal-route/replenishment evidence, product/identity replacement protection and cross-ledger horizontal eligibility cursors. Targeted source review also inspected 0362–0371, 0376, 0381, 0385 and 0386; this is not a claim that every migration has been replayed or runtime-accepted. Preserve full filenames and lexical application order. No D1 migration was applied during static review.

### Toolchain and package metadata

- Root package metadata and the Bun workspace lock now both use package name `swenetr`; the inherited `tanstack_start_ts` scaffold identifier is removed from the root manifest/lock workspace.
- CircleCI and every GitHub Actions workflow pin Bun 1.4.5, matching the DroidRunner workflow; the previous 1.4.4/1.4.5 split is removed.
- `packages/.snapshot.json` still declares source repository `higgsfield-ai/fnf-web`, pinned source ref `b8f86ca2cffa0576a3e85a42e18c78b4f8225de6`, and `bundleSha256: "not-generated-manual-sync"`. This is not a cryptographic bundle digest. It remains a third-party source-provenance/reproducibility blocker; no digest was fabricated and no vendor package was silently re-synced or modified.

### Source authority and release boundary

- Root README and AGENTS continue to identify SWENETR Trade as the owner-designated primary source and SWENETR Network as backup; this GitHub repository is an implementation/reconciliation target and is not a byte-identical production mirror.
- A fresh Trade-primary ↔ GitHub-target file-level parity audit is not part of this repository-only static pass and remains a release prerequisite.
- Guest-order claim delivery still requires the external `GUEST_ORDER_CLAIM_DELIVERY` binding and protected HMAC pepper. Source remains fail-closed when either is absent; no live provider configuration or OTP delivery was verified.
- No production D1 write, migration, deployment, commission activation/collection, funded ledger posting, reserve release, settlement, payout, wallet/FX write or public launch was performed or authorized.

### Verification sequence

The current static audit has not run Bun tests, lint, TypeScript, build, D1, Worker, HTTP/RPC or Android commands. The nine no-test guards remain active on this exact head. Earlier attempts on the preceding head are not evidence of acceptance; their failure/skip reasons are tracked separately. Do not remove the guards or launch verification until the user explicitly authorizes the next phase after this review closes.

---

# Historical repository snapshot — 2026-11-24 (preserved)

Audited ref: fix/shared-commission-payer-split-20261124 @ 27d53d70fe11bdaec64914b1fb9920480dd0d663
Verified source/test HEAD: 27d53d70fe11bdaec64914b1fb9920480dd0d663
Status: current source/test head reports CircleCI verify FAILURE at https://app.circleci.com/workflow/3f4d245b-e6b5-4e92-930f-c554ab6c424f/job/af89df58-b62e-44ba-ad87-a24a0f5e7f22. Raw logs are inaccessible; cause is unknown. PR #97 exact head 8951db49910835b8019332d9eef61dd87b6e25e1 reports CircleCI verify SUCCESS. PR #169 remains Draft/open/unmerged and GitHub reports mergeable; its recorded base 79c5168... is one commit behind PR #97 current head 8951db4.... No rebase/retarget, Termux run, hosted D1 application or production acceptance is claimed.

---

## Historical inventory snapshots

All following dated repository snapshots are retained for provenance. Their counts and branch/PR dispositions are not current; use the 2026-12-04 checkpoint above for active inventory and acceptance.

| Measure | Current observed value |
|---|---:|
| Recursive tree paths | 1,600 |
| SQL migration files | 269 |
| Unique numeric migration prefixes | 261 |
| Test files matching .test.ts/.tsx/.js/.mjs | 204 |
| Documentation files | 133 |
| Branches | 88 |
| Open PRs | 65 |
| Open PRs marked Draft | 65 |
| Open PRs with stale recorded base SHA | 34 |
| Branches without an open PR | 23 |

Current integration chain: PR #169 head 27d53d70... targets PR #97's branch, whose current head is 8951db4..., based on fix/commission-reserve-terminal-states. PR #169 is open/Draft/mergeable but its exact-head CircleCI verify failed; raw cause unavailable. PR #97 exact head 8951db4... has CircleCI verify success. PR #169's recorded base SHA 79c5168... is one commit behind PR #97 current head; no rebase/retarget performed. Termux issue #170 has no runner result. No local Bun/Termux run or hosted D1 application is claimed.

Main is not the current integration baseline: main is 0214b93d5c1311b72c0d97c5f629c8df5416187e and has 779 recursive tree paths, four migrations (0001–0004), and 10 test files. README says source migration is incomplete and the repository is not deployable. The owner-designated primary Trade source has a separate, non-identical lineage. Do not bulk-merge, rebase, or copy migrations from main or Trade.

Migration integrity flags: repeated prefixes are 0116×2, 0117×2, 0118×3, 0119×2, 0122×2, 0123×2, and 0268×2. Missing prefixes in the observed 0001–0279 range are 0054, 0137–0152, 0169, and 0174. These are inventory facts, not instructions to renumber or fabricate files. Latest migration is 0279; it adds the pending commission vault. The later exact-head CircleCI run passed, including the configured local D1 migration smoke/rollback/backup-restore steps. An earlier run on the same source/test tree failed; the discrepancy remains unexplained. Populated pre-0279 database upgrade and remote/production D1 acceptance remain unverified.

PR/branch disposition: all 65 open PRs are Draft. 34 record a base SHA that no longer matches the current base branch; these require graph/diff reconciliation, not automatic closure. The 23 branches without open PRs require content and ancestry review before deletion. PR #71 is explicitly marked superseded, but its own description says to retain it as historical evidence until successor #72 is accepted; therefore it remains open and is not an active integration target. No mass merge, rebase, branch deletion, production migration, deployment, or financial activation is authorized.

Execution rule: structural counts are not completion percentages. A file, migration, test, or PR is not complete merely because it exists. Use exact commit, test, CI, runtime, and acceptance evidence for each status.
---

# SWENETR — Repository Inventory and Integration Reconciliation

**Audit date:** 2026-11-05  
**Audited branch:** `fix/commission-reserve-terminal-states`  
**Audited HEAD:** `f6f53282d8564d7d60149f1aea2af956959f5bff`  
**Purpose:** Current, evidence-based repository inventory and dependency-ordered work queue. This document supplements the Master Plan, Architecture Execution Order, Execution Register, and Error Triage; it does not replace their historical records.

## 1. Snapshot

| Measure | Observed |
|---|---:|
| Files in recursive Git tree | 906 |
| `src/` files | 199 |
| `tests/*.test.ts` files | 64 |
| `docs/` files | 33 |
| Numbered SQL migrations | 142 |
| Repository branches returned by GitHub (including main and working branch) | 69 |
| Open pull requests | 53 |
| Open pull requests marked Draft | 53 |

These are structural counts at the audited commit/API snapshot, not completion percentages. The recursive tree response was not truncated. A file's presence is not proof of runtime integration or acceptance.

## 2. Branch and pull-request governance

The working branch is not `main`. The branch comparison observed during this audit reported the working branch ahead by 2,797 commits and behind by 28 commits relative to `main`. Do not merge, rebase, force-push, close, or delete branches as a cleanup shortcut. First establish the graph, identify stacked PR bases, inspect exact diffs and CI at their exact heads, and preserve all source branches.

### Open pull requests (snapshot)

| PR | Title | Head branch | Base branch | State |
|---:|---|---|---|---|
| #72 | [Draft] Integrate partial reversal foundation on current referral settlement stack | `feat/partial-reversal-on-referral-settlement-stack-20261104` | `feat/automatic-referral-settlement-after-fulfillment-20261103` | Draft |
| #71 | [Superseded Draft] Add exact partial ledger reversal validation foundation | `feat/immutable-partial-ledger-reversals-20261103` | `feat/automatic-referral-settlement-after-fulfillment-20261103` | Draft |
| #70 | [DRAFT] Automatically settle held referral rewards after fulfillment | `feat/automatic-referral-settlement-after-fulfillment-20261103` | `feat/commission-250bp-referral-writer-integration-20261103` | Draft |
| #69 | [DRAFT] Integrate held referral settlement writer with 2.5% commission | `feat/commission-250bp-referral-writer-integration-20261103` | `feat/referral-settlement-atomic-writer-20261103` | Draft |
| #68 | [DRAFT] Add atomic referral settlement execution boundary | `feat/referral-settlement-atomic-writer-20261103` | `feat/transaction-referral-target-next-hop-20261103` | Draft |
| #67 | [P1][Finance] Add atomic held referral settlement writer | `feat/referral-settlement-writer-20261103` | `feat/transaction-referral-target-next-hop-20261103` | Draft |
| #66 | [P1][Finance] Implement approved next-hop transaction referral targets | `feat/transaction-referral-target-next-hop-20261103` | `feat/referral-tree-path-contributions-prstack-20261102` | Draft |
| #65 | [P1][Finance] Persist immutable referral tree path contributions | `feat/referral-tree-path-contributions-prstack-20261102` | `feat/stockout-route-chain-snapshots-prstack-20261101` | Draft |
| #64 | [P1][Commerce] Persist sequential stockout route chains and order snapshots | `feat/stockout-route-chain-snapshots-prstack-20261101` | `feat/referral-settlement-audit-ledger-20261031` | Draft |
| #60 | [P1][Finance] Add append-only actor audit for referral settlement commits | `feat/referral-settlement-audit-ledger-20261031` | `fix/referral-beneficiary-both-roles-20261030` | Draft |
| #57 | fix(finance): bind referral surplus reasons to verified attribution | `fix/referral-surplus-reason-guard-v2-20261030` | `feat/referral-settlement-audit-ledger-20261031` | Draft |
| #56 | fix(finance): include original and receiving merchants in referral rewards | `fix/referral-beneficiary-both-roles-20261030` | `fix/referral-settlement-calendar-timestamp-20261029` | Draft |
| #52 | feat: apply saved buyer and seller commission snapshots to orders | `feat/commission-order-runtime-20261030` | `feat/commission-order-snapshots-20261030` | Draft |
| #51 | feat: add immutable order commission payer snapshots | `feat/commission-order-snapshots-20261030` | `feat/commission-policy-2p5-auction-20261030` | Draft |
| #50 | feat: add owner-approved 2.5% sale and 10% auction commission policy | `feat/commission-policy-2p5-auction-20261030` | `feat/account-active-role-runtime-sync-20261030` | Draft |
| #49 | feat: expose active account roles in authenticated sessions | `feat/account-active-role-runtime-sync-20261030` | `feat/multi-role-account-foundation-20261030` | Draft |
| #48 | feat: add multi-role account assignment foundation | `feat/multi-role-account-foundation-20261030` | `feat/scoped-permission-evaluator-core-20261030` | Draft |
| #47 | feat: add fail-closed scoped permission evaluator | `feat/scoped-permission-evaluator-core-20261030` | `test/referral-canonical-timestamp-error-20261030` | Draft |
| #45 | docs: record approved near-term SWENETR architecture | `docs/architecture-decisions-20261030` | `test/referral-canonical-timestamp-error-20261030` | Draft |
| #44 | test: assert canonical referral timestamp guard error | `test/referral-canonical-timestamp-error-20261030` | `fix/referral-settlement-calendar-timestamp-20261029` | Draft |
| #42 | fix: reject impossible referral settlement commit timestamps | `fix/referral-settlement-calendar-timestamp-20261029` | `test/referral-settlement-timestamp-transition-20261029` | Draft |
| #41 | test: cover referral settlement safe-integer boundary | `test/referral-settlement-safe-integer-boundary-20261029` | `fix/commission-reserve-terminal-states` | Draft |
| #40 | test: prove malformed settlement timestamp is rejected | `test/referral-settlement-timestamp-transition-20261029` | `fix/commission-reserve-terminal-states` | Draft |
| #39 | fix: validate referral settlement commit timestamp | `fix/referral-settlement-commit-timestamp-20261029` | `fix/commission-reserve-terminal-states` | Draft |
| #38 | test: protect preparing referral settlement identity | `test/referral-settlement-preparing-immutability-20261029` | `fix/commission-reserve-terminal-states` | Draft |
| #37 | docs: reconcile referral route evidence with migration 0120 | `docs/reconcile-referral-route-evidence-20261029` | `fix/commission-reserve-terminal-states` | Draft |
| #36 | fix: validate canonical positive TAHAWY Association amounts | `fix/association-tahawy-amount-validation-20261029` | `fix/commission-reserve-terminal-states` | Draft |
| #35 | Draft: integrate separate commission pricing with order ledger | `feat/separate-commission-ledger-integration` | `main` | Draft |
| #31 | Add free GitHub Actions test, typecheck, and build workflow | `ci/free-validation-workflow` | `main` | Draft |
| #30 | Apply SWENETR's 1% share in product pricing and order snapshots | `feat/integrate-project-price-uplift` | `fix/order-placement-snapshot-guard-minimal` | Draft |
| #29 | Add exact SWENETR project price uplift calculator | `feat/project-price-uplift-calculation` | `main` | Draft |
| #28 | [Draft] Define auditable commission ledger requirements | `docs/commission-ledger-design` | `main` | Draft |
| #27 | [Draft] Align order commission status with sale lifecycle | `fix/order-commission-lifecycle` | `main` | Draft |
| #26 | [Draft] Test idempotent order cancellation and stock restoration | `test/order-cancellation-stock-restore` | `main` | Draft |
| #25 | [Draft] Reject stale product snapshots when placing orders | `fix/order-placement-snapshot-guard-minimal` | `main` | Draft |
| #24 | [Draft] Preserve product ownership after order history exists | `fix/product-owner-history-guard-minimal` | `main` | Draft |
| #23 | Draft: reject soft-deleted products during order placement | `fix/order-reject-soft-deleted-products` | `main` | Draft |
| #21 | Draft: enforce commerce ledger and order lifecycle consistency | `fix/commission-order-ledger-consistency` | `main` | Draft |
| #20 | [Draft] Document safe commerce ledger unification | `docs/commerce-ledger-unification-review` | `main` | Draft |
| #19 | [Draft] Unify CI configuration from main | `chore/unify-ci-from-main` | `main` | Draft |
| #18 | Guard order fulfillment with commission ledger invariant | `fix/fulfillment-ledger-invariant` | `fix/adaptation-check-regex` | Draft |
| #17 | Fix SQL projection checks in adaptation guard | `fix/adaptation-check-regex` | `feat/merchant-association-pool` | Draft |
| #15 | [Draft] Enforce fulfillment/allocation atomicity | `fix/fulfillment-allocation-atomicity` | `feat/merchant-association-pool` | Draft |
| #13 | [Draft] Add SWENETR merchant association commission pool | `feat/merchant-association-pool` | `fix/minimum-product-price` | Draft |
| #12 | Draft: Prevent product prices rounding down to zero | `fix/minimum-product-price` | `hosting/cloudflare-adapter-test` | Draft |
| #11 | Draft: Keep IP-wide login throttling after successful auth | `security/login-ip-limit-base-sync` | `hosting/cloudflare-adapter-test` | Draft |
| #10 | Draft: Preserve IP-wide login throttling after successful auth | `security/login-ip-limit-followup` | `hosting/cloudflare-adapter-test` | Draft |
| #9 | [Draft] Harden auth and public commerce endpoints | `fix/p0-security-and-commerce` | `main` | Draft |
| #8 | [Draft] Document account network, referral economics, and compliance gates | `feat/primary-secondary-accounts` | `fix/auth-role-redirect-2026-10-19` | Draft |
| #7 | Fix role-aware auth redirect and verify pull requests | `fix/auth-role-redirect-2026-10-19` | `main` | Draft |
| #5 | Add initial SWENETR agent governance core | `feat/agent-governance-core` | `docs/ai-agent-foundation` | Draft |
| #4 | Define SWENETR AI agent architecture foundation | `docs/ai-agent-foundation` | `main` | Draft |
| #2 | Draft: Verify isolated Cloudflare Workers adapter | `hosting/cloudflare-adapter-test` | `hosting/cloudflare-staging-prep` | Draft |

### Known stacked finance/route chain

The latest open chain is not a flat set of independent PRs:

- #60 audit ledger → #64 route-chain snapshots → #65 referral path contributions → #66 next-hop transaction-referral target → #68 atomic settlement boundary → #69 2.5% writer integration → #70 automatic post-fulfillment settlement → #72 partial reversal integration.
- #67 is an earlier writer candidate based on #66; do not merge it alongside the successor stack without a deliberate diff-level reconciliation.
- #71 is explicitly marked superseded/historical in its description; retain as evidence and do not treat it as a parallel integration target.
- #64/#65/#66/#68/#69/#70/#72 are Draft review vehicles. Draft status is not merge approval or production authorization.

Other important stacks include:
- Account permissions: #47 → #48 → #49.
- Commission policy and order snapshots: #50 → #51 → #52.
- Earlier commerce foundation: #12 → #13 → #17 → #18, with #15 and related fixes requiring dependency review.
- Security/auth: #9, #10, #11 and #7.
- CI/docs/architecture: #2, #4, #5, #19, #20, #28, #31, #45.

## 3. Migration inventory

There are 142 numbered SQL migration files. Six numeric prefixes collide:

| Prefix | Files |
|---|---:|
| 0116 | 2 |
| 0117 | 2 |
| 0118 | 3 |
| 0119 | 2 |
| 0122 | 2 |
| 0123 | 2 |

The six duplicate prefixes account for seven additional filenames beyond one per prefix. The exact paths are:
- `0116_stockout_receiver_must_be_merchant.sql`
- `0116_tahawy_aggregation_source_reservation.sql`
- `0117_stockout_route_notification_status_guard.sql`
- `0117_tahawy_claim_requires_fulfilled_order.sql`
- `0118_association_tahawy_floor_remainder_surplus.sql`
- `0118_stockout_notification_identity_immutable.sql`
- `0118_stockout_notifications_are_append_only.sql`
- `0119_scope_notification_audit_guards.sql`
- `0119_tahawy_aggregation_source_amount_required.sql`
- `0122_association_requires_three_fulfilled_sales.sql`
- `0122_referral_reserve_reclassification_ledger.sql`
- `0123_referral_reserve_net_pool_conservation.sql`
- `0123_stockout_route_requires_real_sales.sql`

Do not rename or renumber historical migrations merely to make prefixes unique. Validate the full filenames, lexical application order, local D1 migration ledger, repeat-apply behavior, and populated-database compatibility before proposing forward-only cleanup.

The older execution-plan text that says 135 migrations and older triage text that says 128 migrations are stale relative to this 142-file snapshot. Preserve those as dated observations; update the current inventory references rather than rewriting history.

## 4. Latest verified source checkpoint

At audit start, HEAD was `f6f53282d8564d7d60149f1aea2af956959f5bff`. The available status evidence for that exact commit was CircleCI success. This proves only the configured jobs for that SHA. It does not prove production D1 concurrency, a populated production upgrade, legal readiness, payout readiness, or public-release readiness.

Current working tree contains recent commission evidence-preview hardening, immutable order event protection, and stockout route journey schema. The latest migrations inspected directly:
- `0133_versioned_commission_rate_rebuild.sql`
- `0134_commission_rate_restatement_preview.sql`
- `0135_order_events_append_only.sql`
- `0136_stockout_route_journey_sessions.sql`

Their presence does not establish all corresponding writers/readers or runtime flows are complete.

## 5. Dependency-ordered execution queue

### P0-A — Establish one integration graph (BLOCKING)
1. Capture all 69 branches and 53 open PR heads/bases.
2. Build a branch-to-PR-to-commit graph and identify unreachable/unreferenced branches.
3. Inspect each stacked PR diff against its declared base; identify duplicate patches and superseded candidates.
4. Compare each candidate with the working branch and `main`; classify as already integrated, safe cherry-pick/reimplementation, blocked by dependency, superseded, or owner-review required.
5. Preserve all branches and do not merge any Draft PR without exact-SHA checks and conflict review.

**Exit evidence:** complete PR/branch matrix, dependency DAG, and per-PR disposition.

### P0-B — Migration/schema integrity
1. Reconcile all 142 migration files and six duplicate prefixes.
2. Verify schema tests enumerate every duplicate-prefix group.
3. Verify clean local D1 apply and second-apply no-op.
4. Verify all migrations appear in the local Wrangler migration ledger.
5. Review populated pre-migration compatibility and trigger interactions.
6. Do not alter production D1 or renumber historical files.

**Exit evidence:** exact-SHA CI, migration ledger output, and populated-database compatibility evidence or explicit blocked status.

### P0-C — Commerce, identity, and security acceptance
1. Trace registration, login, logout, sessions, role selection, and scoped authorization from UI to Worker to D1.
2. Trace product ownership, stock reservation, order placement, cancellation, fulfillment, and immutable order snapshots.
3. Prove idempotency, response-loss replay, rollback, and stock restoration.
4. Test tenant isolation, CSRF/origin, IP rate limits, and owner-only endpoints.
5. Separate local Worker/D1 integration evidence from remote/production concurrency evidence.

### P1-A — Commission/referral settlement
1. Finish the exact attribution evidence and route-chain verification.
2. Reconcile #66/#68/#69/#70/#72 as one successor stack; compare #67 and #71 as non-parallel/historical candidates.
3. Verify reserve conservation across tree, transaction referral, surplus, and TAHAWY destinations.
4. Verify atomic settlement, idempotent retry, partial reversal, compensation, actor audit, and terminal-state guards.
5. Keep payouts and all live money movement disabled until all gates pass and are separately authorized.

### P1-B — Stockout route lifecycle
1. Complete route creation, trusted receiver selection, notifications, and maximum-three-reroute rules.
2. Link immutable journey hops and path snapshots to the actual fulfilled order.
3. Prove canonical product/manufacturing-year match and participant-role records.
4. Prove route evidence flows into transaction-referral attribution.

### P1-C — Currency precision and TAHAWY
1. Resolve source provenance/licensing and immutable currency-precision release design.
2. Trace every amount/currency writer and persisted snapshot.
3. Preserve legacy unknown precision; do not activate an unapproved registry.
4. Keep live-currency conversion, SWENETR issuance/redemption, and payouts disabled pending legal/accounting approval.

### P2 — Product/UI completion
1. Build a route-to-screen inventory with authorization, data contract, loading/error states, and interaction tests.
2. Close store/product/order/merchant dashboards.
3. Close POS, barcode, supplier integrations, auction workflow, language coverage, and owner control center.
4. Do not label screens operational until the full UI→API→DB→test path is evidenced.

### P3 — Release acceptance
1. Legal/privacy/terms review.
2. Security and accessibility review.
3. Full end-to-end acceptance and operational-cost review.
4. Design/build completion.
5. Explicit owner authorization before any public deployment or access enablement.

## 6. Status vocabulary

Use only: `NOT STARTED`, `IN PROGRESS`, `CODED`, `TESTED`, `PRODUCTION VERIFIED`, `BLOCKED`, or `SUPERSEDED`. Attach exact commit, test name, CI run, review, or runtime evidence to every status. Never infer tested or production-verified from code presence.

## 7. Explicit safety boundary

This audit and backlog update does not authorize:
- merging Draft PRs or deleting branches;
- force-pushing or rewriting migration history;
- applying migrations to production;
- commission restatement execution or historical ledger mutation;
- reward settlement, payout, FX conversion, wallet transfer, or money movement;
- production deployment or public access.

The current owner-approved commission policy remains 2.5% of eligible gross sale value, borne separately by the buyer, split 50/20/20/10. Historical order/allocation facts remain immutable; any approved retroactive adjustment must be append-only, idempotent, auditable, and separately gated.


## 8. Exact PR-stack comparison and check results — 2026-11-05 follow-up

The following results come from comparing each PR head against its declared base and reading the combined status for the exact PR head SHA. A green result applies only to that SHA and its configured checks.

| PR | Compare result | Exact-head CircleCI | Disposition |
|---:|---|---|---|
| #60 | 77 commits ahead, no behind | failure | BLOCKED; inspect run #3146 before advancing the stack |
| #64 | 57 commits ahead, no behind | failure | BLOCKED; inspect run #3204; includes large route schema and Worker RPC changes |
| #65 | 96 commits ahead, no behind | success | Candidate only; keep stacked and review migrations 0148–0151 with downstream changes |
| #66 | diverged: 33 ahead / 43 behind | failure | BLOCKED; declared base is not its merge base; reconcile its alternate migration 0150 against #65 before proceeding |
| #67 | diverged: 22 ahead / 5 behind | success | Earlier writer candidate; not interchangeable with #68/#69/#70; do not integrate in parallel |
| #68 | 68 commits ahead, no behind | success | Candidate atomic-boundary layer, but dependent on #66 and not independently mergeable to working branch |
| #69 | diverged: 11 ahead / 40 behind | success | Candidate 2.5% integration; rebase/reconcile divergence before considering it |
| #70 | 60 commits ahead, no behind | failure | BLOCKED; inspect run #3574 before advancing to #72 |
| #71 | diverged: 72 ahead / 41 behind | success | Superseded historical candidate; preserve, do not merge alongside #72 |
| #72 | 370 commits ahead, no behind | success | Latest successor candidate; depends on #70 despite green exact-head status; do not merge until #70 failure and full stack acceptance are resolved |

**Critical consequence:** The stack is not merge-ready. PR #60, #64, #66, and #70 have failing exact-head CircleCI statuses; #66 and #69 also diverge from their declared bases. The green checks on #65/#67/#68/#69/#71/#72 do not make the full chain green. The working branch is not a safe landing base for a bulk merge.

### Current working branch documentation checkpoint

After adding this inventory and updating the architecture/execution register, working branch HEAD is `7ac95c93f894630a554f6956731bbe0629377e3a`. CircleCI `ci/circleci: verify` reports success for this exact documentation checkpoint. This does not clear the failed PR heads above or certify production acceptance.


## Exact open-PR reconciliation snapshot — 2026-11-05

All 53 open Draft PRs were individually checked against their current PR base/head SHAs using GitHub compare and exact-head combined status. Ahead/behind are the GitHub compare result for the base SHA and head SHA returned by the PR at inspection time; they are not a merge recommendation. `no status` means no combined status was reported for that exact head, not that checks passed.

| PR | Ahead | Behind | Exact-head CI |
|---:|---:|---:|---|
| #72 | 370 | 0 | success |
| #71 | 72 | 0 | success |
| #70 | 60 | 0 | failure |
| #69 | 11 | 0 | success |
| #68 | 68 | 0 | success |
| #67 | 22 | 0 | success |
| #66 | 33 | 0 | failure |
| #65 | 96 | 0 | success |
| #64 | 57 | 0 | failure |
| #60 | 77 | 0 | failure |
| #57 | 19 | 0 | success |
| #56 | 16 | 0 | failure |
| #52 | 26 | 0 | success |
| #51 | 6 | 0 | failure |
| #50 | 6 | 0 | failure |
| #49 | 1 | 0 | failure |
| #48 | 3 | 0 | failure |
| #47 | 1 | 0 | failure |
| #45 | 1 | 0 | failure |
| #44 | 1 | 0 | failure |
| #42 | 197 | 0 | failure |
| #41 | 1 | 0 | success |
| #40 | 3 | 0 | failure |
| #39 | 2 | 0 | failure |
| #38 | 1 | 0 | success |
| #37 | 9 | 0 | success |
| #36 | 4 | 0 | success |
| #35 | 486 | 15 | failure |
| #31 | 2 | 0 | no status |
| #30 | 114 | 0 | failure |
| #29 | 2 | 0 | no status |
| #28 | 2 | 0 | no status |
| #27 | 2 | 0 | no status |
| #26 | 1 | 0 | no status |
| #25 | 3 | 0 | no status |
| #24 | 6 | 0 | failure |
| #23 | 9 | 0 | no status |
| #21 | 508 | 15 | success |
| #20 | 15 | 0 | no status |
| #19 | 3 | 0 | success |
| #18 | 45 | 0 | success |
| #17 | 21 | 0 | no status |
| #15 | 461 | 0 | failure |
| #13 | 80 | 0 | no status |
| #12 | 18 | 0 | no status |
| #11 | 4 | 0 | no status |
| #10 | 6 | 0 | no status |
| #9 | 120 | 0 | no status |
| #8 | 45 | 0 | no status |
| #7 | 35 | 0 | no status |
| #5 | 145 | 0 | no status |
| #4 | 4 | 0 | no status |
| #2 | 64 | 0 | no status |

### Disposition from this snapshot

- **Do not mass-merge.** Every listed PR remains Draft. Exact-head green status is necessary evidence only; it does not prove integration safety, migration compatibility, or production acceptance.
- **Explicit failing heads:** #60, #64, #66, #70, #15, #30, #35, #39, #40, #42, #44, #45, #47, #48, #49, #50, #51, #56, #24. (Other failing rows above are included in this exact-head list.)
- **Large divergence / integration risk:** #21 (508 ahead / 15 behind), #35 (486 / 15), #72 (370 / 0), #15 (461 / 0), #42 (197 / 0), #9 (120 / 0), #30 (114 / 0), #13 (80 / 0), #60 (77 / 0), #71 (72 / 0), #2 (64 / 0), #18 (45 / 0), #8 (45 / 0), #7 (35 / 0). These need source-level ancestry and scope review before retargeting or merge.
- **No exact-head status reported:** #31, #29, #28, #27, #26, #25, #23, #20, #17, #13, #12, #11, #10, #9, #8, #7, #5, #4, #2. A missing status is not a pass.
- **Priority sequencing:** resolve security/auth and order lifecycle gates first; then the commerce/fulfillment atomicity lineage; then commission-policy/order snapshot lineage; then the referral/stockout settlement chain. Keep currency precision and reversal design gated until immutable source-version propagation and migration tests are complete.
- **Known hard blocker:** PRs #65 and #66 both introduce distinct migration files numbered `0150`; they also create overlapping SQL object names. See TRIAGE-015 in `docs/ERROR-TRIAGE.md`. This cannot be fixed by merely changing the test's expected duplicate-prefix list.

This snapshot does not alter any branch, PR, migration, financial record, or deployment. Refresh exact heads and statuses before any future disposition.


## Cross-branch ancestry audit — all 53 open PRs vs working branch (2026-11-05)

This is a separate comparison from the prior table. Each PR head was compared with the working branch baseline `fix/commission-reserve-terminal-states` at exact SHA `5f45f84a54b64a5971bf024f362d9006cc1085b3`. The first numeric column is commits unique to the PR head relative to that baseline; the second is commits unique to the working branch. This baseline predates the subsequent buyer-paid pricing helper and documentation commits, so refresh the counts before any integration.

| PR | Relation | PR-only commits | Working-only commits |
|---:|---|---:|---:|
| #72 | diverged | 905 | 451 |
| #71 | diverged | 566 | 451 |
| #70 | diverged | 535 | 451 |
| #69 | diverged | 475 | 451 |
| #68 | diverged | 504 | 451 |
| #67 | diverged | 453 | 451 |
| #66 | diverged | 436 | 451 |
| #65 | diverged | 446 | 451 |
| #64 | diverged | 350 | 451 |
| #60 | diverged | 293 | 451 |
| #57 | diverged | 238 | 451 |
| #56 | diverged | 216 | 451 |
| #52 | diverged | 100 | 451 |
| #51 | diverged | 74 | 451 |
| #50 | diverged | 68 | 451 |
| #49 | diverged | 62 | 451 |
| #48 | diverged | 61 | 451 |
| #47 | diverged | 58 | 451 |
| #45 | diverged | 58 | 451 |
| #44 | diverged | 57 | 451 |
| #42 | diverged | 200 | 451 |
| #41 | diverged | 1 | 451 |
| #40 | diverged | 3 | 451 |
| #39 | diverged | 2 | 451 |
| #38 | diverged | 1 | 451 |
| #37 | diverged | 9 | 451 |
| #36 | diverged | 4 | 451 |
| #35 | diverged | 144 | 2475 |
| #31 | diverged | 17 | 2817 |
| #30 | diverged | 132 | 2817 |
| #29 | diverged | 17 | 2817 |
| #28 | diverged | 17 | 2817 |
| #27 | diverged | 17 | 2817 |
| #26 | diverged | 16 | 2817 |
| #25 | diverged | 18 | 2817 |
| #24 | diverged | 21 | 2817 |
| #23 | diverged | 24 | 2817 |
| #21 | diverged | 166 | 2475 |
| #20 | diverged | 30 | 2817 |
| #19 | diverged | 18 | 2817 |
| #18 | diverged | 8 | 2594 |
| #17 | behind | 0 | 2631 |
| #15 | diverged | 461 | 2652 |
| #13 | behind | 0 | 2652 |
| #12 | behind | 0 | 2732 |
| #11 | diverged | 4 | 2750 |
| #10 | diverged | 6 | 2750 |
| #9 | diverged | 135 | 2817 |
| #8 | diverged | 95 | 2817 |
| #7 | diverged | 50 | 2817 |
| #5 | diverged | 149 | 2817 |
| #4 | diverged | 4 | 2817 |
| #2 | diverged | 4 | 2750 |

### Branch-lineage implications

- Current working branch vs `main`: **2,817 commits ahead and 28 commits behind** at this same comparison snapshot; relation is diverged. The merge base is `b1e08979cee61f11e893c2d81a5cc980ea30956b`. Do not merge main wholesale.
- Referral settlement stack #60–#72 is divergent from the working branch by 293–905 PR-only commits and 451 working-only commits. It must be ported/reconciled, not merged as a clean fast-forward chain.
- Older PRs #21/#35 are 166/144 PR-only commits but 2,475 working-only commits; #15 is 461 PR-only and 2,652 working-only. These are separate historical lineages, not safe integration candidates.
- PRs #17, #13 and #12 are behind the working baseline with zero PR-only commits; treat their content as already ancestral/superseded unless file-level review proves otherwise.
- The within-PR-base matrix above remains useful for each PR's internal stack position, but it must not be mistaken for compatibility with the current working branch.

**Disposition:** no branch retargeting, rebase, merge, cherry-pick, or deletion was performed. Select one canonical working branch and port only reviewed changes with migration/test reconciliation.


## Follow-up PR source review — legacy commission snapshot chain (2026-11-05)

Reviewed exact changed-file lists and the relevant policy/runtime sources for PRs #50, #51, #52, #29, #30 and #35.

| PR | Source change | Current-branch compatibility | Disposition |
|---|---|---|---|
| #50 | Adds `commission-policy.ts` for 2.5% ordinary sale / 10% auction, but divides the ordinary commission 50% buyer / 50% seller | Conflicts with the explicit owner decision that the buyer pays the entire commission; current branch uses immutable payer rule `commission-payer-v1-buyer-full-fee` and seller fee zero | Do not merge; retain as historical proposal, port only any auction-specific requirements after a separate policy review |
| #51 | Adds migration 0137 for order payer snapshots, dependent on #50's split policy | Competing snapshot schema and payer economics; current branch has migration 0153 and distinct versioned snapshot columns | Do not apply alongside current migration; compare schema and preserve the buyer-only rule |
| #52 | Runtime integration of #50/#51; its imported policy computes half buyer / half seller charges | Direct policy conflict; current `placeOrder` calculates the entire 2.5% as buyer fee and records seller commission as zero | Superseded as an integration path; do not merge or cherry-pick wholesale |
| #29 | Standalone project-price uplift calculator | Not required by buyer-paid commission model; merchant listed gross remains unchanged | Review for unrelated utility only; no commission-price uplift |
| #30 | Applies legacy 1% project uplift through order pricing and migration 0014/0015 | Conflicts with separate buyer-paid fee and the prohibition on automatically increasing merchant-listed price | Obsolete for commission pricing; do not merge |
| #35 | Broad early commerce baseline, including project pricing, initial schema and CI changes | Its history is far behind current branch and includes superseded pricing/schema contracts | Historical baseline only; port isolated missing requirements after diff review |

**Important:** Current branch implementation is versioned as ordinary-sale policy v4 / rate v2 250bp / payer v1 buyer-full-fee / split v2 50-20-20-10. It leaves `orders.total_minor` as merchant gross, stores the fee separately, and returns a distinct buyer payable total. This is not evidence that auction commission is implemented; auction remains a separate subsystem and needs its own approved transaction/payer/snapshot lifecycle.

No PR was merged, closed, force-pushed, or deleted as part of this review. All six remain open Drafts until a deliberate owner-directed cleanup or integration decision.


## Referral PR stack — exact migration 0150 collision review (2026-11-05)

The PR #65 and PR #66 branches each contain a different migration numbered `0150`, not merely duplicate filenames with identical contents:

- PR #65: `0150_transaction_referral_target_and_participant_evidence.sql`. It archives legacy scalar targets, makes the target nullable, validates first outgoing receiver/NULL terminal semantics, and creates append-only route-participant role evidence keyed to the immutable order snapshot/hop.
- PR #66: `0150_transaction_referral_target_and_route_roles.sql`. It also makes the target a deterministic projection and adds route-role evidence, but uses a different schema: `fulfillment_evidence_id` and `evidence_snapshot_json` instead of PR #65's `evidence_id` and `participant_snapshot_json`, and a different identity/idempotency shape.
- PR #65 then adds `0151_referral_settlement_explicit_route_hop_identity_guard.sql`, which validates explicit chain, order snapshot, hop, and sequence identity in schema-v2 settlement evidence.
- PR #66's 0150 cannot be layered after PR #65's 0150 unchanged: both alter the same transaction-referral target column and create `transaction_referral_reward_route_participants` with incompatible column sets and trigger contracts.

**Disposition:** treat the two 0150 migrations as competing implementations, not sequential migrations. Select one canonical participant-evidence contract only after reconciling the target branch's route snapshot schema (current branch 0136 session/hop model vs PR #64 chain/snapshot model). Port required invariants into one migration sequence with a unique new prefix; do not install both tables/triggers or renumber an already deployed migration. Add a populated DB migration fixture proving legacy target archival, NULL terminal target, first outgoing receiver, all source/receiver role rows, complete-set commit guard, idempotency, and immutability.


## Referral settlement writer stack — dependency and porting review (2026-11-05)

Reviewed the changed-file surfaces of PRs #60, #64, #65, #66, #67, #68, #69, #70, #71 and #72. The writer is not a standalone module that can safely be cherry-picked into the current working branch:

| Layer | PR(s) | Main dependency introduced | Current working-branch gap / disposition |
|---|---|---|---|
| Audit and ancestry foundation | #60 | settlement audit header, seller ancestry snapshots and multi-merchant ancestry guards (0143–0145) | Current branch has read-only evidence validation but not this settlement header/audit schema; port schema only after checking current referral edge semantics |
| Route journey and order binding | #64 | route-chain/order snapshot schema (0146–0147), Worker RPC integration | Current branch uses migration 0136 journey sessions/hops; reconcile identity and terminal event contracts before porting |
| Referral path and explicit route participant evidence | #65 | path contributions (0148), schema-v2 route snapshot guards (0149), participant evidence (0150), explicit hop identity guard (0151) | Competes with #66's different 0150 schema and relies on #64 chain snapshot; do not merge as-is |
| Alternate route-role semantics | #66 | alternate 0150 route-role and target schema | Same migration prefix/table name as #65 but incompatible column/trigger contract; select one canonical schema and assign a new unique migration prefix |
| Early settlement writer | #67 | `referral-settlement-writer.ts` and SQLite writer tests | Based on the route/schema stack; superseded as the atomic-boundary candidate by #68/#69; do not merge alongside successor |
| Atomic materialize/readback/orchestration | #68 | ordered first-primary D1 batch, materializer, readback verifier, orchestrator, route-role and TAHAWY plans | Depends on the route evidence tables from the PR stack and settlement header/audit schema absent from current branch; pure modules may be reviewed, but no wholesale cherry-pick |
| API integration | #69 | exposes writer from commerce API and extends RPC coverage | Depends on the #67 writer and target semantics; integrate only after schema and atomic writer are reconciled |
| Failure recovery | #70 | batch recovery/fault injection and expanded RPC tests | Depends on #69 integration; its failed exact-head CI blocks adoption until causes are reproduced and fixed |
| Partial reversal and currency snapshots | #71 | partial ledger reversal and currency snapshot contracts | Separate follow-on work; described as superseded/historical in the current stack, not an authorization to alter balances |
| Extended D1 bridge and migration history | #72 | partial reversal D1 fixtures, migration historical backfill, TAHAWY source guard (0152) | Green status is inherited from a large dependent stack; it does not resolve #70 failure or current-branch schema divergence |

**Safe next sequence:** (1) freeze the chosen route snapshot/participant evidence contract; (2) port and validate the required additive schema on the current 0136 journey model with a populated SQLite fixture; (3) independently review attribution and reserve conservation; (4) implement an owner-only writer that creates only held beneficiary/reclassification rows and an immutable settlement audit, using one first-primary D1 batch; (5) verify full readback and duplicate replay; (6) inject a failure at every batch phase and prove rollback; (7) keep release/payout disabled. No writer or payout is activated by this review.

## Refreshed referral-stack and branch inventory — 2026-11-05

**Comparison baseline:** working branch `fix/commission-reserve-terminal-states`, exact commit `1ae9e4bd7a198d598c295b6e5c811c519b509360`. Its CircleCI `ci/circleci: verify` status is **success**. At this snapshot GitHub reports **53 open PRs** and **72 branches**. The working branch is diverged from `main` (2,987 commits unique to the working branch, 28 unique to main; merge base `b1e08979cee61f11e893c2d81a5cc980ea30956b`). This is inventory evidence, not merge approval.

### Exact PR head checks for the referral/settlement stack

| PR | Head SHA | CircleCI | Current disposition |
|---:|---|---|---|
| #60 | `a18af8313ca6e75a5c61a44f13bb92d7c6dbe5a7` | Failure, run 3146 | Keep Draft; failure cause not established from available logs |
| #64 | `1d5341f5a75e3d834a83e5e55b9caaf6103cd12a` | Failure, run 3204 | Keep Draft; competing route-chain schema; failure cause not established |
| #65 | `a6167c6f032988dda9c39e14edc5653313dcbc3c` | Success | Keep Draft; depends on #64's route snapshot schema and collides on migration 0150 |
| #66 | `3c4d2b491289daf44e07a1491852879a254777b3` | Failure, run 3316 | Keep Draft; alternate 0150 participant/role schema; failure cause not established |
| #67 | `7d3b9f6cf4d3c01f3159a784596dd3657799cc92` | Success | Earlier writer branch; not the current #68→#69→#70 integration path |
| #68 | `c0f68b7ed7eadbee149722175c2108fac602b5bf` | Success | Atomic batch boundary, but depends on #66's schema stack |
| #69 | `ce2d3611926b707bb619c73e85e5b028a1e272ac` | Success | Writer integration; inherits #68/#66 dependency chain |
| #70 | `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4` | Failure, run 3574 | Automatic fulfillment settlement; keep Draft and do not adopt until failure is reproduced and fixed |
| #71 | `125adcaf1aa0aa2d1661528e1adc57c580fda05e` | Success | Explicitly superseded by #72; historical review evidence only |
| #72 | `d6d14eb049faaf9068eaf09242df43729dd9f522` | Success | Current successor review vehicle; currency/reversal work remains design-only and unactivated |

A green check on a dependent PR does not override a failing parent/base, schema conflict, or working-branch divergence.

### Updated branch divergence against the working branch

| PR | Branch | PR-only commits | Working-branch-only commits |
|---:|---|---:|---:|
| #60 | `feat/referral-settlement-audit-ledger-20261031` | 293 | 621 |
| #64 | `feat/stockout-route-chain-snapshots-prstack-20261101` | 350 | 621 |
| #65 | `feat/referral-tree-path-contributions-prstack-20261102` | 446 | 621 |
| #66 | `feat/transaction-referral-target-next-hop-20261103` | 436 | 621 |
| #67 | `feat/referral-settlement-writer-20261103` | 453 | 621 |
| #68 | `feat/referral-settlement-atomic-writer-20261103` | 504 | 621 |
| #69 | `feat/commission-250bp-referral-writer-integration-20261103` | 475 | 621 |
| #70 | `feat/automatic-referral-settlement-after-fulfillment-20261103` | 535 | 621 |
| #71 | `feat/immutable-partial-ledger-reversals-20261103` | 566 | 621 |
| #72 | `feat/partial-reversal-on-referral-settlement-stack-20261104` | 905 | 621 |

All ten comparisons are `diverged`; none is a fast-forward or clean continuation of the active working branch.

### Migration and route-model decision gate

- The active working branch has the 0136 journey-session/hop model. It does not currently contain the PR-stack migrations 0143–0152.
- PR #64 introduces migrations 0146/0147 and a second route-chain/order-snapshot model. Its schema and table contracts must not be layered onto 0136 without a deliberate compatibility design.
- PR #65 adds `0150_transaction_referral_target_and_participant_evidence.sql` and `0151_referral_settlement_explicit_route_hop_identity_guard.sql`.
- PR #66 adds a different `0150_transaction_referral_target_and_route_roles.sql`, with incompatible columns and evidence/trigger contracts. PR #70's stack inherits this #66 variant.
- PR #68/#70 add `0151_commission_rate_250bp_versioned.sql`, which conflicts by migration number with PR #65's route-hop identity guard. The two 0151 migrations are not interchangeable.
- Therefore migration prefixes 0150 and 0151 are competing branch-local proposals, not a sequential pair. Do not merge both stacks, rename an already-applied migration, or cherry-pick the full route/writer stack. The active branch's 0136 model remains the working integration target until a reviewed port defines one unique additive migration sequence.
- #60's actor audit migrations 0143–0145, #65's path-contribution schema, #66's route-role evidence, and #68–#70's writer/readback modules may be reviewed as source material, but must be adapted to the active schema and independently tested. No writer, automatic invocation, reserve release, or payout is authorized by this inventory.

**No action taken on GitHub workflow state:** no PR was merged, closed, retargeted, rebased, force-pushed, or deleted; no branch was renamed or deleted; no migration was renamed or applied remotely. Refresh this matrix after any subsequent branch or PR update.


## Exact referral PR-stack refresh — 2026-11-07

This refresh supersedes the 2026-11-05 exact-head/check snapshot above for the PRs listed here. Metadata and combined statuses were re-read from GitHub for each current PR head. All remain Draft/open; no PR was merged, retargeted, rebased, closed, or deleted.

| PR | Head branch → base branch | Exact head | Mergeable | CircleCI exact-head | Current disposition |
|---:|---|---|---|---|---|
| #60 | `feat/referral-settlement-audit-ledger-20261031` → `fix/referral-beneficiary-both-roles-20261030` | `a18af8313ca6e75a5c61a44f13bb92d7c6dbe5a7` | yes | **failure** (run 3146) | Blocked; do not advance until failure is diagnosed and migration stack is reconciled |
| #64 | `feat/stockout-route-chain-snapshots-prstack-20261101` → #60 head | `1d5341f5a75e3d834a83e5e55b9caaf6103cd12a` | yes | **failure** (run 3204) | Blocked; its 0146/0147 route snapshot schema is a competing model to active-branch migration 0136 |
| #65 | `feat/referral-tree-path-contributions-prstack-20261102` → #64 head | `a6167c6f032988dda9c39e14edc5653313dcbc3c` | yes | **success** | Draft candidate only; depends on #64 and its 0150/0151 migration contracts |
| #66 | `feat/transaction-referral-target-next-hop-20261103` → #65 head | `3c4d2b491289daf44e07a1491852879a254777b3` | no | **failure** (run 3316) | Blocked; alternate 0150 participant/role schema conflicts with #65's 0150 |
| #67 | `feat/referral-settlement-writer-20261103` → #66 base | `7d3b9f6cf4d3c01f3159a784596dd3657799cc92` | no | **success** | Earlier writer candidate; do not integrate in parallel with #68/#69/#70 |
| #68 | `feat/referral-settlement-atomic-writer-20261103` → #66 head | `c0f68b7ed7eadbee149722175c2108fac602b5bf` | yes | **success** | Atomic-boundary candidate, still dependent on #66's schema stack |
| #69 | `feat/commission-250bp-referral-writer-integration-20261103` → #68 head | `ce2d3611926b707bb619c73e85e5b028a1e272ac` | no | **success** | 2.5% integration candidate; not mergeable with declared base at this refresh |
| #70 | `feat/automatic-referral-settlement-after-fulfillment-20261103` → #69 head | `bb8cd3bd928399dcacd1a57a98e9141bc7884cc4` | yes | **failure** (run 3574) | Blocked; successor #72 must not be merged around this failed dependency |
| #71 | `feat/immutable-partial-ledger-reversals-20261103` → #70 prior base | `125adcaf1aa0aa2d1661528e1adc57c580fda05e` | no | **success** | Superseded historical candidate; preserve as evidence, do not merge alongside #72 |
| #72 | `feat/partial-reversal-on-referral-settlement-stack-20261104` → #70 head | `243ab0408c6d6aff69de91c445d6dad2a3edfdca` | yes | **success** | Latest successor candidate, but depends on failed #70 and remains Draft; no merge authorization |

### Active working branch separation

- The current working branch remains `fix/commission-reserve-terminal-states`; it is **not** the head of an open PR in this refresh. The PR query for that exact head returned no open PR. PR #41 is an older one-file test branch whose base is this working branch; it is not the current integration stack.
- The working branch contains the 0136 order-scoped journey-session/hop model and the owner-only held-entitlement materializer/audit. The PR #64–#72 stack uses a separate branch lineage with different route-snapshot and participant-evidence migrations. It is not a fast-forward or safe bulk-merge target for the working branch.
- Migration 0150 remains a direct conflict: #65's `0150_transaction_referral_target_and_participant_evidence.sql` and #66's `0150_transaction_referral_target_and_route_roles.sql` define incompatible columns/guards. PR #70 inherits the #66 variant. Migration 0151 also conflicts between #65's route-hop identity guard and #68/#70's 250bp rate-version migration.
- #72's green check does not cure #70's failing prerequisite or the failed #60/#64/#66 layers. #69 and #66 are not mergeable at this refresh; #71 is explicitly superseded.

**Disposition:** keep the current working branch isolated while selecting one canonical integration line. Do not merge, cherry-pick, retarget, rebase, force-push, rename, or delete branches/PRs until a reviewed migration-port plan resolves 0136 versus 0146/0147 and the competing 0150/0151 contracts. No GitHub workflow or PR state was changed by this audit.


## Active-branch D1 migration filename/order audit — 2026-11-07

The active branch contains six repeated numeric prefixes. These are **distinct migration filenames**, not duplicate D1 migration identities: Wrangler/D1 records the complete filename (without `.sql`) in `d1_migrations`, and applies the files in deterministic lexical filename order. The existing local D1 harness applies migrations twice, then checks that every checked-in numbered SQL filename appears in the local migration ledger. The latest verified CI run on commit `1b21d1589761df4eb6123093ca34974eb64e2181` passed the configured pipeline, including that local-only migration harness.

| Prefix | Exact lexical application order | Dependency observation |
|---|---|---|
| 0116 | `0116_stockout_receiver_must_be_merchant.sql`; `0116_tahawy_aggregation_source_reservation.sql` | Separate stockout recipient guard and TAHAWY source-claim/release lock. |
| 0117 | `0117_stockout_route_notification_status_guard.sql`; `0117_tahawy_claim_requires_fulfilled_order.sql` | Separate notification-state guard and fulfilled-order claim guard. |
| 0118 | `0118_association_tahawy_floor_remainder_surplus.sql`; `0118_stockout_notification_identity_immutable.sql`; `0118_stockout_notifications_are_append_only.sql` | The two stockout notification migrations both initially create the same identity-trigger name with different bodies; `IF NOT EXISTS` means the first definition wins at this point. The following 0119 scope migration explicitly drops and recreates the trigger pair with the intended stockout-only scope. Preserve this exact sequence unless a new migration replaces it safely. |
| 0119 | `0119_scope_notification_audit_guards.sql`; `0119_tahawy_aggregation_source_amount_required.sql` | Scope correction runs before the independent exact-source-amount guard. |
| 0122 | `0122_association_requires_three_fulfilled_sales.sql`; `0122_referral_reserve_reclassification_ledger.sql` | Separate Association eligibility and referral-reserve schema additions. |
| 0123 | `0123_referral_reserve_net_pool_conservation.sql`; `0123_stockout_route_requires_real_sales.sql` | Separate referral reserve conservation and stockout real-sales eligibility guards. |

### Audit disposition

- No filename collision exists in the current branch: all migration basenames are unique, and the local migration ledger checks full names. Repeated numeric prefixes alone are not grounds to renumber already-published migrations.
- The 0118/0119 notification-trigger dependency is order-sensitive and has been explicitly recorded above. A future migration should use a new unique numeric prefix and should not rewrite these historical files.
- The current branch includes migrations through 0136 and 0153–0160. Migrations 0137–0152 are not present on this branch; related candidates exist on the separate open PR stack described above. Their absence is not to be papered over by importing individual SQL files or renumbering without a reviewed dependency/port plan.
- This is a source and CI-ledger audit. It is not a claim that production/remote D1 has been inspected, backed up, migrated, or accepted.


### Additional cross-stack migration-number collisions discovered in PR #72 — 2026-11-07

A file-level patch audit of PR #72 shows that the conflict is broader than the 0150/0151 collisions already listed above. PR #72 adds three more migrations whose numeric prefixes are already occupied by different active-branch migrations:

| Prefix | Active working-branch migration | PR #72 migration | Conflict / required handling |
|---|---|---|---|
| 0153 | `0153_buyer_paid_commission_order_snapshot.sql` | `0153_customer_referral_entitlement_exclusion.sql` | Different schema/trigger purpose. Active migration defines the immutable buyer-paid 250bp order snapshot; PR migration imposes customer-ancestry exclusion and merchant-only reward/path guards. Both cannot be treated as the same migration version. The customer-exclusion policy is not assumed approved merely because it appears in a PR. |
| 0154 | `0154_commission_allocation_order_snapshot_guard.sql` | `0154_customer_ancestry_snapshot_guard_update.sql` | Different guard contracts. Active migration binds allocations/fulfillment to buyer-paid order snapshots; PR migration replaces referral-settlement attribution validation to accept the alternate v2 route-snapshot schema. It depends on the #64–#65 chain/route-hop schema and cannot be copied alone. |
| 0155 | `0155_referral_channel_rule_version.sql` | `0155_transaction_referral_excludes_terminal_executor.sql` | Different purpose. Active migration versions the referral-channel allocation policy; PR migration adds horizontal reward terminal-executor exclusion. Both are separate schema changes and need unique new migration numbers in a reconciled port, not silent replacement or renumbering of applied files. |

PR #72 also adds `0152_tahawy_aggregation_claim_requires_exact_held_beneficiary.sql`, which is a new migration on that branch but must be reviewed against active 0116/0119/0159–0160 TAHAWY guards before porting. Its 0153–0155 changes assume the PR branch's own earlier 0146–0151 schemas. They are not drop-in additions to the active branch.

**Owner-policy boundary:** PR #72's migration 0153 rejects customer ancestry and requires merchant-only ancestry. The owner explicitly rejected customer participation in *horizontal transaction referral*. That decision does not, by itself, settle whether a customer account may be a registration-referral ancestor in the *vertical registration tree*. Keep the two channels separate; do not merge this PR migration or change vertical eligibility until that distinct policy is explicitly resolved. The approved beneficiary-cardinality rule remains one actual verified ancestor per level on the target account's chain.

**Disposition:** the active branch's migrations 0153–0157 remain authoritative for their existing full filenames and historical behavior. Any selected PR-stack functionality must be ported as new uniquely numbered migrations after a dependency review, with populated-database tests covering both existing active migrations and the imported feature. Do not rewrite or renumber existing migrations.


### 2026-11-08 — active migration and branch graph reconciliation

The active working branch now contains 168 numbered SQL files through 0180, with 161 unique numeric prefixes. Repeated-prefix groups remain 0116, 0117, 0118, 0119, 0122, and 0123. The 0118/0119 sequence is intentionally ordered: two 0118 migrations use `IF NOT EXISTS` for the same identity-trigger name, the second adds the no-delete guard, and 0119 drops/recreates the final scoped trigger pair. The other repeated-prefix groups are separate schema domains. Missing prefixes in the 0001–0180 range are 0054, 0137–0152, 0169, and 0174. Do not renumber or backfill these historical gaps.

CircleCI passed on code/test/RPC head `fb096b73704ea2eb346263faa832f2025f18b8f5`, including the local D1 harness that applies migrations twice and verifies every full migration filename appears in `d1_migrations`. The latest documentation head `e71673ab039d81c957e27253acfe6fffee0ad598` also passed CircleCI. This remains local-emulator evidence.

GitHub compare reports `main` and `fix/commission-reserve-terminal-states` are diverged: 4,693 commits ahead, 30 behind, merge base `b1e08979cee61f11e893c2d81a5cc980ea30956b`, and a 300-file compare response cap. The repository has 53 open draft PRs; six (#36–#41) directly target the working branch as their base, while other PRs form additional stacked chains. No open PR currently proposes the active working branch directly into main. No merge/rebase/PR action was taken. The branch remains an isolated implementation line until a reviewed dependency-aware integration plan exists.

**Current P0 status:** source inventory and branch graph captured; populated historical migration/replay/rollback evidence, hosted D1 concurrency/isolation, production Worker default-off inspection, and explicit release approval remain open.

## Current open-Draft PR stack disposition — 2026-11-24

All 65 currently open PRs are Draft. This is a dependency graph, not a flat merge queue.

| Workstream | PR chain / relationship | Current disposition |
|---|---|---|
| Shared commission payer | #169 → #97 → fix/commission-reserve-terminal-states | Active policy/code review chain. #169 implements v5 1.25%/1.25% payer snapshots; #97 is the failing base and blocks a fully green chain. |
| Termux runner | #145 → ops/termux-test-runner-bootstrap-20261122 | Separate verification-runner recovery stack. Do not merge into commerce until its output/claim lifecycle is independently accepted. |
| TAHAWY SQL repair | #140 → fix/commission-reserve-terminal-states | Narrow SQL literal repair; compare against current target before integration. |
| Adaptation contract | #89 → fix/commission-reserve-terminal-states | Test/guard repair; compare exact diff and current adaptation script before integration. |
| Stockout route | #83 → fix/commission-reserve-terminal-states; #81 → main | #83 has stale base SHA and is non-mergeable in the current snapshot. #81 is based on incomplete main and has the documented test-fixture/schema-lineage defect; neither is an integration target yet. |
| Budget Surplus / architecture / agents | #78 → #77 → #76 → #74; #75 is an agent-orchestrator sibling based on #74 | Keep as a separate stacked design/feature family. #78 contains unique Budget Surplus correction work; do not replace newer #77 files wholesale with #78. |
| Referral settlement / reversal | #72 → #70 → #69 → #68 → #66 → #65 → #64 → #60 | Treat as one successor stack; review migration and schema lineage before any integration. #67 is an earlier writer candidate and must not be merged alongside #68 without diff reconciliation. #71 is explicitly superseded by #72, but its own PR description requires retaining it as historical evidence until #72 is accepted. |
| Referral beneficiary / guard fixes | #57 depends on #60; #56 is an earlier beneficiary-role fix | Compare against the successor settlement stack; no parallel reserve/settlement integration. |
| Commission v4 buyer-only stack | #50 → #51 → #52 | Historical buyer-pays-full-fee implementation. New v5 shared-payer behavior is ported on #169; preserve #50–#52 as evidence, but do not merge them unchanged into the current branch. |
| Legacy commerce/security/hosting/identity PRs | #2, #4, #5, #7–#13, #15, #17–#21, #23–#31, #35–#49 | Old branch histories with mixed bases and overlapping schema/source changes. Require exact file/diff and migration dependency review; do not treat their age, green status or Draft state as disposition. |

### Already-present or superseded changes — retain evidence, avoid duplicate integration

The 2026-11-22 stale-PR audit records that PR #36's canonical TAHAWY amount guard and PRs #38/#39/#40/#41's referral timestamp/immutability/safe-integer assertions already have equivalents on the active branch. PR #37 is an older documentation proposal whose current document has since advanced. These are not merge candidates without a demonstrated missing behavior. The audit explicitly requested retaining the drafts pending owner/administrative cleanup; no PR was closed here.

**Cleanup boundary:** the only repository-file cleanup performed in this audit was deletion of the zero-byte, unreferenced docs/KNOWLEDGE-BASE-EXECUTION-REGISTER.md placeholder. No source branch, non-empty document, migration, test, PR or historical evidence was deleted. All 23 branches without an open PR remain preserved until their exact content and ancestry are reviewed.

