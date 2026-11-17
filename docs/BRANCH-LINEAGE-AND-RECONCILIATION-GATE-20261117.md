# SWENETR — Branch Lineage and Reconciliation Gate

**Date:** 2026-11-17  
**Status:** Evidence recorded; reconciliation intentionally blocked  
**Repository:** `ismaileltahawy2/SWENETR`  
**Compared refs:** `docs/core-architecture-boundary-map-20261114` and `main`

## 1. Verified comparison

GitHub compare reports the two refs as **diverged**:

- Architecture/documentation branch head at comparison time: `0f7618f49cdfc852785db56d22a6097e8b1feef3`.
- Common merge base: `b1e08979cee61f11e893c2d81a5cc980ea30956b`.
- `main` has 60 commits that are not present on the architecture branch.
- At the comparison snapshot whose architecture HEAD was `23c5de624e638546e11f5c8c12397a28be719013`, the architecture branch had 7,695 commits not present on `main`.
- The compare endpoint lists changes on the `main` side across CI configuration, architecture and recovery documentation, commerce referral-settlement modules, route/UI files, and verifier/settlement tests.

This is a material lineage discrepancy, not a simple one-commit lag. The counts are GitHub's compare metadata and should not be interpreted as a clean fast-forward plan.

## 2. Additional observed evidence on main

The recent main history includes:

- `90390a7` — D1 backup/restore runbook.
- `432fe24` — database recovery gate in the master plan.
- `9bf98cc` — D1 backup readiness and blockers.
- `f2762d5` — read-only agent task review inbox specification.
- `3707299` — verifier credential allocator identity test.
- `bd7f6a8` — verifier quarantine retry metadata test.

The exact `bd7f6a8` commit reports CircleCI `ci/circleci: verify` **success**. This status belongs to that main commit only. It does not validate the architecture branch, its D1 harness, or production D1.

The architecture branch's previously recorded `0f7618f` status remains **pending** at the latest status read in this review. The prior harness commit `b7b5034` also reports pending now; the status must not be described as failure or success without a terminal result.

## 3. Safety decision

Do not merge, rebase, force-push, cherry-pick, or copy files between these refs as an automatic cleanup. The divergence and overlapping ownership of architecture, CI, commerce, and agent files make an unreviewed integration unsafe.

Until a canonical-lineage decision is explicitly made:

1. Keep work isolated to the named architecture branch.
2. Treat `main` as a separate active line, not as a source to merge wholesale.
3. Do not infer that a passing main CI run validates the architecture branch.
4. Compare exact files and their domain ownership before any selective transfer.
5. Preserve financial, identity, authorization, migration, and deployment boundaries during reconciliation.
6. Do not change production, database bindings, deployment state, or public access.

## 4. Ordered reconciliation work

1. Produce a path-level inventory of files changed on both refs, grouped by architecture domain and risk class.
2. Identify the current authoritative implementation for each overlapping domain: commerce/ledger, AI task control plane, agent runtime, UI/routes, migrations, and CI.
3. Identify commits on either side that are already represented on the other side, rather than relying only on aggregate ahead/behind counts.
4. Build a selective integration map with explicit keep/adapt/defer decisions; do not perform the integration in this discovery step.
5. Validate the proposed map with exact-head tests and CI on a disposable branch before any merge request.
6. Obtain owner approval for the canonical branch and integration direction before changing branch topology.

## 5. Current disposition

**No branch topology or source code was changed by this review.** This document is an architecture/repository-governance record committed only to `docs/core-architecture-boundary-map-20261114`.

The next safe action is the path-level overlap and ownership inventory. Production recovery remains independently blocked: the D1 backup is not verified, restore is not tested, and the documented production/preview database identity must be confirmed through the owner-authorized Cloudflare account before any remote operation.

## 6. Path-level overlap and ownership inventory

A first-pass fetch of the paths returned by GitHub's compare endpoint confirms that several are not safe file-level copies:

| Path / area | `main` observation | Architecture-branch observation | Reconciliation risk |
|---|---|---|---|
| `.circleci/config.yml` | 1,200 bytes; compact verify job | 4,740 bytes; expanded checks and architecture-boundary gates | High: CI coverage and triggers differ |
| `.github/workflows/verify.yml` | 790 bytes; pushes to `main` | 1,913 bytes; multiple branch/PR triggers and additional checks | High: workflow scope differs |
| `scripts/check-adaptation.mjs` | 2,848 bytes; narrow active-file checks | 27,210 bytes; broader SWENETR contract checks | High: replacing either version may drop required assertions |
| `src/lib/api/commerce.functions.ts` | 17,192 bytes | 191,968 bytes | Critical: major API/runtime surface mismatch; no whole-file transfer |
| `src/lib/commerce/referral-settlement-plan.ts` | 4,997 bytes; user-path input | 11,516 bytes; merchant-ancestry input and separate customer/merchant path allocation | Critical: financial attribution contract differs |
| `src/lib/commerce/retroactive-descendant-family-ids.ts` | 1,021 bytes | 1,336 bytes; includes additional reserve/route/TAHAWY families | High: retroactive audit coverage differs |
| `src/routes/dashboard.tsx` | 20,000 bytes | 37,555 bytes; stockout routing, notifications, restock and role workspace paths | High: product workflow coverage differs |
| `src/routes/login.tsx` | 4,339 bytes | 4,951 bytes; typed route search and role-specific workspace routing | Medium/high: account journey contract differs |
| `src/routes/app.tsx` | 387 bytes | 379 bytes | Low: both redirect the generic template to dashboard |
| `tests/referral-settlement-plan.test.ts` | 3,678 bytes | 15,686 bytes | Critical: test fixtures and business invariants differ |
| `tests/referral-settlement-writer-sqlite.test.ts` | 7,919 bytes | 25,866 bytes | Critical: transaction/fault/recovery coverage differs |
| Agent verifier tests | New 55,341-byte verification suite and 6,531-byte upgrade test | These exact test paths are absent | High: main has additional agent-verifier test coverage |
| Agent architecture and D1 recovery docs | Present on `main` | These exact document paths are absent | Medium/high: governance evidence is not synchronized |

The same-path size differences are diagnostic only; byte size does not establish which implementation is correct. The exact API signatures and tests must be reviewed semantically before any integration.

### Domain ownership map

- **Commerce/financial attribution:** the architecture branch currently carries the richer merchant-ancestry settlement shape and larger writer tests. Preserve its existing user-approved rules (no customer horizontal referrals; merchant-only horizontal attribution) unless a reviewed source change proves otherwise. Do not transplant `main` settlement logic by file copy.
- **Commerce API and merchant journeys:** the architecture branch contains materially broader server-function and dashboard surfaces. Any selected `main` changes must be ported as small, domain-reviewed patches with explicit regression tests.
- **CI and adaptation contracts:** keep the architecture branch's wider contract checks as the baseline during discovery. Compare workflow intent and required steps, not only file names.
- **Agent platform:** `main` contains recent verifier-credential/quarantine tests and a separate agent-platform architecture document. The architecture branch's own agent/task/control-plane model must be compared against these contracts before selective transfer.
- **Database recovery:** `main` has the D1 backup/restore runbook and recovery gate. Its blocker remains owner verification of the production Cloudflare account/database and a separate restore target. No remote operation is authorized or evidenced.
- **Shared route shells:** `/app` has equivalent redirect behavior, but this low-risk similarity does not reduce the risk in adjacent route/API files.

### Revised reconciliation order

1. Lock the current architecture branch as the working documentation/architecture line; do not move its financial behavior.
2. Complete semantic diffs for the commerce API, referral settlement planner/writer, migration set and route contracts.
3. Compare AI task/mission/verifier schemas and migrations by stable domain contract, not migration number alone.
4. Reconcile CI only after the exact intended test inventory is agreed.
5. Prepare a per-change transfer list with source SHA, destination path, expected behavior, test, and rollback note.
6. Ask for owner direction only when the evidence is sufficient to choose which line is canonical; until then, no merge or cherry-pick.

## 7. Financial attribution semantic comparison

A direct source comparison of `src/lib/commerce/referral-settlement-plan.ts` and its tests found a material policy-contract difference:

- On `main`, the vertical-tree input is `verifiedRootToLeafUserIds`: a generic user ancestry that is not typed as belonging to a specific merchant route.
- On the architecture branch, the input is `verifiedMerchantAncestries`, each tied to a distinct `merchantId`; the planner explicitly returns zero customer-tree share/rewards, preserves separate merchant path contributions, and validates the persisted 53-position depth ceiling.
- The architecture-branch tests explicitly cover merchant-only ancestry, multiple merchant paths, shared referrers with separate path attribution, and no customer-tree reward. The main tests cover a generic user path and do not express those same merchant-only path contracts.

This is a **critical financial-policy reconciliation item**. The architecture-branch shape is the one that encodes the currently recorded restriction that customer accounts are not horizontal transaction-referral beneficiaries and that customer purchase activity must not be converted into referral-link commission. Do not replace it with the generic main input or infer that main's generic type proves customer rewards are actually paid. Trace the caller, eligibility resolver, persisted attribution snapshot, and writer before any code transfer.

The main-side `tests/referral-settlement-writer-sqlite.test.ts` imports `../src/lib/commerce/referral-settlement-writer`; the exact module path could not be resolved through the repository contents endpoint on `main` during this review, although the architecture branch has that writer module. This is an unresolved tree-resolution discrepancy, not a confirmed build defect. Verify the main tree/module path and exact tested commit before relying on that test as implementation evidence.

## 8. Exact-head CI status at this checkpoint

- Main commit `bd7f6a834b3f740dc40969461a0b5c6925824135`: CircleCI `ci/circleci: verify` = **success**.
- Architecture-branch commit `0f7618f49cdfc852785db56d22a6097e8b1feef3`: CircleCI = **pending** at the latest status read.
- Architecture-branch documentation commits `11045f2` and `0b62899`: CircleCI = **pending** at the latest status read.
- The path-inventory commit `f864352696e0815f36df78102ac38a2fa24b1d38` had no status entry at the time it was checked.

These statuses are per-commit. No test suite was run locally in this session, and no D1 migration/restore was executed.

## 9. Server-function surface comparison

A static export-name inventory of `src/lib/api/commerce.functions.ts` found:

- `main`: 13 exported symbols.
- Architecture branch: 38 exported symbols.
- All 13 main exports also exist by name on the architecture branch.
- The architecture branch has 25 additional exports, including AI task history/events/results/audit, supplier preparation, approval queue and approval recording, admin task listing, read-only commerce-resource access, notifications, stockout route discovery/creation, merchant stock replenishment, canonical-product review, referral reserve settlement, and owner-only Budget Surplus/project-share controls.

This is a **surface inventory only**. Matching export names do not prove matching schemas, authorization, transport registration, or semantics. The architecture branch's wider API surface has corresponding server-boundary and route/test work that must not be dropped by replacing the file with the smaller main version.

The architecture branch is therefore not merely a documentation-only variant of main. Its commerce API, merchant workflow and agent-control-plane surfaces are materially broader, while main has a newer independent verifier-credential/quarantine test line. Reconciliation must preserve both sides' domain-specific evidence rather than selecting one branch based on recency or default-branch status.

## 10. CI contract comparison

The `.circleci/config.yml` comparison confirms that both refs run dependency installation, UI/adaptation checks, lint, typecheck, tests and production build. The architecture branch additionally runs:

- A complete non-selective Bun test suite after the CircleCI smarter-testing step.
- Local-only D1 migration smoke tests.
- PDSE source inventory, audited domain map and P0-A financial lineage checks.
- Immutable work-package plan generation and artifact verification.
- Dependency-aware human-review readiness and synchronization-ledger verification.
- Cloudflare Worker build plus HTTP/RPC security tests on the configured branch allowlist.
- Generated server-function transport-ID verification and AI server-only bundle isolation.

The main CircleCI config does not include those additional steps. This is a CI coverage delta, not proof that all architecture-branch checks currently pass. The architecture branch must retain its broader gates unless a specific check is demonstrated redundant or invalid and its replacement is approved.

The main GitHub Actions workflow is also narrower: it triggers on `main` and runs UI/adaptation checks, typecheck, tests and build. The architecture-branch workflow has a wider branch/PR trigger set. Do not copy the main workflow over the architecture branch.

## 11. Migration-history and repository-readiness comparison

A direct GitHub Contents API inspection of the `migrations/` directory found:

- `main`: **4 migration files** (`0001_init.sql` through `0004_storefront_taxonomy_feedback.sql`).
- Architecture branch: **214 migration files**, including the commerce/referral/commission ledger history and AI task-control-plane migrations through `0207_ai_execution_plan_capability_registry_parity.sql`.

The first, third and fourth migration files have identical blob SHAs on both refs. The second migration is not identical: both create the basic users/sessions/products/orders/order-events schema, but `main` additionally inserts three demonstration products; the architecture branch does not. Thus even the shared early migration sequence is not byte-for-byte identical.

The migration difference is not a routine pending-migration issue. A deployment or migration run using the four-file `main` migration set would not create the tables, ledgers, triggers, constraints and AI execution-plan structures introduced by the architecture branch's later migrations. Conversely, blindly applying all 214 branch migrations to an environment whose schema/data lineage is unknown is not authorized or safe. The actual target D1 migration history and schema must be inspected read-only before any migration plan is proposed.

### Readiness-document inconsistency on main

The current `main/README.md` says the full application source migration is not complete and explicitly says the repository must not be treated as deployable. However, `main/docs/REPOSITORY-STATUS.md` contains a historical 2026-10-18 statement that source files were imported and a recursive tree of 757 entries was verified. The same status document is marked last updated 2026-10-18 and includes historical CI/hosting blockers. These are not equivalent claims: the README appears to describe current readiness while the status document is a dated historical snapshot. Neither proves present deployment readiness.

The architecture branch's repository-status file is more explicit that much of its content is historical and points to active registers, but its own CI remains pending at the last exact-head check.

### Safety disposition

1. Treat the four-file `main` migration set as a reduced/incomplete schema lineage relative to the architecture branch; do not use it as a migration source for the full SWENETR architecture.
2. Treat the 214-file architecture migration sequence as the candidate source history for architecture review, not as permission to apply it to a live database.
3. Require a read-only inventory of the actual target D1 database: applied migration names/checksums, sqlite_master objects, schema_version where applicable, and environment/database identity. Do not expose secrets or customer data in the report.
4. Build a migration compatibility matrix: clean-install, upgrade-from-each-supported-baseline, idempotence/reapply behavior, and rollback/forward-fix strategy. SQLite DDL rollback assumptions must be verified, not presumed.
5. Reconcile the README and repository-status readiness language with a dated, exact-commit status before any release claim.
6. No D1 access, migration execution, restore, deploy, or branch merge was performed in this review.

## 12. Migration filename collision and replay-order review

A filename-level audit of the 214 architecture-branch migrations found nine duplicated numeric prefixes:

- `0116`: stockout receiver guard / TAHAWY source reservation.
- `0117`: stockout notification-status guard / TAHAWY fulfilled-order claim guard.
- `0118`: Association TAHAWY remainder / stockout notification identity / stockout notification append-only.
- `0119`: notification audit-scope guards / TAHAWY source-amount requirement.
- `0122`: Association three-sale eligibility / referral reserve reclassification ledger.
- `0123`: referral reserve conservation view and guards / stockout real-sales route guard.
- `0180`: Association in-stock product guard / referral-tree payout disabled.
- `0201`: AI action-manifest ledger / completed-read output guard.
- `0202`: AI exact completed-read evidence guard / stockout route-hop three-sale guard.

There are also absent numeric prefixes `0054`, `0133`, `0142`, and `0208`. A missing number is not, by itself, a broken migration: the D1 migration ledger records full migration names, not a requirement that every integer be present. Likewise, the duplicate prefixes do not prove a collision in the full migration names; all 214 filenames are distinct.

### Specific same-object interaction

The two `0118` stockout-notification migrations both declare `trg_stockout_notification_identity_immutable`. The append-only migration also adds a no-delete trigger. The following `0119_scope_notification_audit_guards.sql` explicitly drops and recreates both notification triggers with a narrower route-linked scope. This is a deliberate correction sequence, but it creates a dependency on the migration runner applying the full filenames in the intended deterministic order. The `0118` Association migration and the other duplicate-prefix pairs create separate objects.

### Harness coverage and remaining proof

The architecture branch's `scripts/test-d1-local.sh` does the following when actually run:

1. applies migrations to the test-only local Wrangler D1 database;
2. applies them a second time to check that the migration ledger prevents reruns;
3. lists the D1 migration ledger;
4. checks that every checked-in SQL filename is recorded in `d1_migrations`;
5. checks selected schema columns, tables, views and triggers.

The script does **not** independently assert a canonical migration execution order for duplicate numeric prefixes, nor does it include an upgrade fixture for every supported pre-existing schema baseline in the inspected section. The second apply checks no-op behavior, not upgrade correctness. The harness has not been executed in this review; CircleCI was pending for the last checked architecture-branch commit.

### Decision

- Do not renumber existing migrations in place: changing historical migration filenames can make already-applied databases see them as new migrations.
- Do not add a uniqueness guard for numeric prefixes without first changing the naming convention safely; it would reject the existing history.
- Keep full migration filenames immutable once applied.
- Add a deterministic clean-install and upgrade fixture that asserts the resulting D1 schema and critical trigger definitions, and records the applied full filenames.
- If future migrations are added, allocate a unique, monotonically increasing prefix and verify the repository's migration naming policy before commit.

## 13. Test inventory and D1 harness presence

A directory-level inventory found **150 test files on the architecture branch** and **8 on `main`** at the compared refs. The architecture branch includes broad AI/task-control-plane coverage (approval, capability registry, execution plan, result lifecycle/readback/recovery/replay, authorization, D1 smoke contract and supplier workspace), plus financial ledger, stockout routing, migration and RPC/security tests. The eight main tests include the newer agent-verifier credential verification and credential-version reservation upgrade tests, which remain a distinct contribution to preserve.

The following architecture-branch D1 acceptance artifacts are absent from `main`:

- `wrangler.d1-test.jsonc` — isolated local-only D1 test configuration.
- `scripts/test-d1-local.sh` — local migration apply/reapply, migration-ledger and schema/trigger smoke harness.
- `migrations/0207_ai_execution_plan_capability_registry_parity.sql` — current AI execution-plan capability/resource registry parity guard.

The architecture branch's test directory contains `ai-d1-smoke-contract.test.ts`, `ai-execution-plan.test.ts`, `ai-capability-registry.test.ts`, and related AI task lifecycle/result/authorization tests. There is no exact test file named `ai-execution-plan-capability-registry-parity.test.ts`; the D1 harness and related AI tests are the actual evidence sources to inspect. The main branch's 8-test inventory does not include these architecture-branch D1/AI contracts.

This count is an inventory, not a quality score: a larger test count does not prove correctness, and the two branches' tests target different contracts. Reconciliation must preserve main's verifier credential coverage while retaining the architecture branch's broader business, ledger, migration, and AI-control-plane coverage. The proposed selective integration map must list tests independently from production source changes.

## 14. Symmetric comparison and completeness limits

The earlier 20-path inventory came from comparing the architecture branch as the base against `main` as the head; it therefore described the main-side changes only. A reverse comparison (`main` as base, architecture branch as head) now reports:

- At the same fixed comparison snapshot (`23c5de624e638546e11f5c8c12397a28be719013`), the architecture branch had **7,695 commits not present on `main`**.
- `main` has **60 commits not present on the architecture branch**.
- Shared merge base remains `b1e08979cee61f11e893c2d81a5cc980ea30956b`.
- The compare response returned 300 file entries: 222 under `docs/`, 72 under `migrations/`, and 3 CI/config paths in the returned sample.

The 300 returned entries are not a complete path-level inventory of the architecture-only side; the compare response is bounded, and the sample is heavily weighted toward alphabetically earlier `docs/` and `migrations/` paths. It does not show the complete `src/`, `tests/`, or `scripts/` delta. Directory-level inventories independently confirm that the architecture branch has 214 migrations and 150 test files, compared with 4 migrations and 8 test files on `main`.

Accordingly, the previous table is explicitly a **first-pass inventory of selected overlapping/main-side paths**, not a full branch reconciliation. A complete inventory must be built from the branch trees and grouped by path/domain, not inferred from the capped compare response. No merge, cherry-pick, or source transfer has been performed.

## 15. Direct source-tree inventory beyond the compare response

Direct directory listings (rather than the bounded compare file list) establish the following current tree counts:

| Directory | `main` | Architecture branch | Main difference |
|---|---:|---:|---|
| `src/lib/commerce/` | 2 files | 58 files | 56 architecture-only commerce/domain modules |
| `src/routes/` | 12 files | 20 files | 8 architecture-only AI/admin/order/supplier routes |
| `scripts/` | 3 files | 20 files | 17 architecture-only D1, Worker/RPC, AI-boundary and PDSE tools |
| `tests/` | 8 files | 150 entries (149 files + 1 directory) | Large architecture-branch test suite |
| `migrations/` | 4 files | 214 files | 210 architecture-only migration files |

The 56 additional commerce modules cover, among other areas, money/currency and FX evidence, commission allocation, TAHAWY, referral ancestry/distribution/settlement, path contributions, partial ledger reversal, inventory/order read models, stockout routing, and D1 batch readback/recovery. The eight additional routes cover AI task and approval administration, AI workspace, developer workspace, order detail/list and supplier workspace. The 17 additional scripts include local D1 migration tests, HTTP/RPC security harness, AI client/server boundary verifier, server transport verifier, and PDSE inventory/planning/synchronization tooling.

The directory inventory also confirms that the main branch has no `wrangler.d1-test.jsonc` and no `scripts/test-d1-local.sh`, while the architecture branch has both. This reinforces that the main branch's passing CI cannot be used as a proxy for architecture-branch database or agent-control-plane acceptance.

### Reconciliation consequence

The source-tree difference is broad and domain-structural, not limited to the 20 paths in the main-side compare sample. Preserve the architecture branch's additional domain modules/routes/scripts as the current candidate architecture baseline during review. Preserve main's distinct verifier credential/quarantine work as a candidate contribution, but port it only after its data model, authorization boundary, migration prerequisites and regression tests are reconciled with the architecture branch's agent credential model.

## 16. Main verifier-test dependency closure — confirmed missing paths

The main-only commit `bd7f6a834b3f740dc40969461a0b5c6925824135` adds/updates `tests/agent-verifier-credential-verification.test.ts`. Its imports and test setup directly reference:

- Six implementation modules under `src/lib/agents/` (credential authentication/provision/revocation, quarantine cleanup, effect verification evidence and D1 secret-envelope store).
- Multiple migrations, including `0203_agent_verifier_credentials.sql`, `0205_agent_verifier_credential_rotation.sql`, `0225_agent_verifier_secret_envelopes.sql`, `0226_agent_verifier_secret_quarantine.sql`, `0227`–`0230`, `0232`–`0234`, `0236`, `0237`, `0239`, and `0242`.

The exact implementation and migration paths referenced by that test returned 404 on `main`. The main `src/lib/` directory has no `agents/` subdirectory, and its `migrations/` directory contains only `0001`–`0004`. The companion main-only upgrade test `tests/agent-verifier-credential-version-reservation-upgrade.test.ts` also reads migrations `0227`–`0239`, which are absent on `main`.

Main `package.json` defines `test` as `bun test tests/*.test.ts`, and main `.circleci/config.yml` invokes `bun run test`. The commit `bd7f6a8` nevertheless has a reported CircleCI combined status of **success**. This is a direct static dependency-closure contradiction between the checked-out main tree and the test source, not yet a diagnosed CI failure: the CircleCI step logs could not be retrieved in this review, so it is not known whether the test step ran, whether a different checkout/config was used, or whether the status belongs to an unexpected pipeline execution.

### Required action before trusting main's green status

1. Inspect the exact CircleCI job for `bd7f6a8` and confirm the checkout SHA, config path, executed command, and test discovery output.
2. Re-run the main test command in a clean checkout of the exact commit in a valid Bun environment.
3. Either restore the missing implementation/migration dependencies to main through a reviewed integration, or remove/relocate the orphaned tests only if their intended feature is explicitly deferred and their coverage is preserved elsewhere.
4. Do not treat the green status on `bd7f6a8` as proof of verifier implementation correctness until the dependency closure and actual executed test list are evidenced.

This issue is isolated to the main verifier-test addition and does not invalidate the architecture branch's separate agent task/control-plane implementation. It is a high-priority CI integrity blocker for main.

## 16. Main-branch verifier test dependency mismatch

A focused re-check of the exact `main` HEAD (`bd7f6a834b3f740dc40969461a0b5c6925824135`) found a source/test-tree inconsistency:

- `package.json` defines `test` as `bun test tests/*.test.ts`.
- `tests/` contains exactly eight test files, including `agent-verifier-credential-verification.test.ts` and `agent-verifier-credential-version-reservation-upgrade.test.ts`.
- The credential verification test imports six modules under `../src/lib/agents/`; a direct path lookup for `src/lib/agents/authenticate-agent-verifier.server.ts` returns 404, and a directory listing confirms there is no `src/lib/agents/` directory on `main`.
- The test reads migration files `0203_agent_verifier_credentials.sql`, `0205_agent_verifier_credential_rotation.sql`, `0225_agent_verifier_secret_envelopes.sql`, `0226_agent_verifier_secret_quarantine.sql`, `0242_agent_verifier_secret_quarantine_guards.sql`, and the allocator/reservation migrations `0227` through `0239`; none of those files exists in the `main/migrations/` directory, which contains only `0001`–`0004`.
- The upgrade test independently reads `0227`, `0228`, `0229`, `0230`, `0232`, `0233`, `0234`, `0236`, `0237`, and `0239`, also absent from `main`.

This is stronger than a general branch difference: the checked-in test sources reference required modules and migration files that are not present in the same branch tree. Since the configured test script includes both files, a normal full test run should attempt to load them. However, the exact main HEAD currently reports CircleCI `ci/circleci: verify` = **success**. The CircleCI job log was not retrievable during this review, so it is not yet possible to determine whether the test step was skipped, ran against a different checkout/artifact, used a different command, or whether the reported status is stale/mis-associated.

### Required resolution before treating main's green status as evidence

1. Inspect the CircleCI job `43a4b3b3-2189-4fb1-91fd-e3ca5d8b32ca` for workflow `fee422e1-d1cd-410a-a728-363009aa065c`, tied to the exact commit above.
2. Confirm the checked-out SHA and actual test command printed in the job log.
3. Confirm whether the two verifier test files are included in the test runner's discovered file list.
4. Reconcile the source/test/migration tree in a dedicated follow-up commit; do not delete or rewrite the tests merely to make the command green. Their intent and implementation provenance must first be recovered from the authoring branch/history.
5. Re-run the full test suite on the corrected exact HEAD and preserve the resulting test report/artifact.

**Disposition:** main's green CircleCI status remains recorded as a status-provider result, but it is not accepted as verified full-suite evidence until this discrepancy is explained. No test files or production files were modified as part of this finding.

### Additional unresolved main test dependency

The main-side `tests/referral-settlement-writer-sqlite.test.ts` also exists, but its referenced `src/lib/commerce/referral-settlement-writer.ts` and `src/lib/commerce/referral-settlement-writer/index.ts` both return 404 on `main`. The planner module `src/lib/commerce/referral-settlement-plan.ts` does exist. This is a third concrete test dependency mismatch, independent of the verifier test issue.

A targeted check of the auxiliary `chore/unify-ci-from-main` branch did not find the missing verifier implementation, verifier migrations, or referral writer module either. It therefore does not currently resolve the dependency provenance question.

The test-tree issue now covers at least three missing source dependencies (two verifier module/migration families plus the referral writer) and cannot be dismissed as one mistaken test import.

### CI status cross-check for the two test-only commits

The GitHub commit API confirms the two verifier test files were introduced in separate test-only commits:

- `3707299d5f35cdc142cec64b1c4612b5b3d0c1c8` (`test(agents): assert allocator identity after migration guard`) changed only `tests/agent-verifier-credential-version-reservation-upgrade.test.ts`; CircleCI reports success.
- `bd7f6a834b3f740dc40969461a0b5c6925824135` (`test(agents): verify verifier quarantine retry metadata`) changed only `tests/agent-verifier-credential-verification.test.ts`; CircleCI reports success.

Neither commit added the imported `src/lib/agents/` implementation or any of the referenced verifier migrations. The second commit is current `main` HEAD. Both successful status results therefore coexist with the missing dependencies on their exact trees. This materially strengthens the need to inspect the actual job logs and checkout/test-discovery output; it still does not prove which CI step was skipped or why.

The intended correction is not to change the status badge or remove tests. The pipeline must prove that every committed test is discovered and that its imported source/migration dependencies exist in the same immutable commit.

## 17. Referral settlement semantic audit against owner decisions

The architecture-branch implementation was checked against the explicit owner decision in `docs/OWNER-DECISION-2026-11-06-CUSTOMER-REFERRAL-EXCLUSION.md`, the target semantics in `docs/P1-TRANSACTION-REFERRAL-TARGET-SEMANTICS.md`, and the settlement design.

### Vertical registration component

- The attribution resolver deliberately does not load customer ancestry. It resolves merchant-role ancestry only and verifies every upstream beneficiary has role `merchant`.
- For an order without a stockout route, the ancestry subject is the seller merchant. For an order with a verified route, the ancestry cohort is every distinct merchant appearing in the complete route, including the final executor. Each merchant's own subject account is excluded from its ancestry.
- Empty ancestry chains do not dilute active chains. The vertical merchant component is split equally across active chains; each chain is then distributed root-to-leaf by geometric weights `1:2:4:8...`, so the merchant nearest the sale receives the greatest weight.
- Path-level contributions are preserved separately when the same upstream user appears in more than one merchant chain; the aggregate beneficiary total is derived from those paths. Customer ancestry remains an empty legacy snapshot slot.

This matches the recorded owner decision that the full vertical component is merchant-only and that each merchant in the fulfilled route contributes an independent ancestry chain. It is not an accidental inclusion of the terminal executor as a horizontal beneficiary.

### Horizontal transaction component

- The resolver derives the horizontal cohort from distinct source/original merchants that routed the sale onward. The terminal receiving/executing merchant remains in immutable route evidence but is excluded from horizontal rewards.
- The route is tied to the fulfilled order, commission allocation, exact snapshot/chain/hops, canonical product identity, terminal merchant/product and fulfillment evidence. Hop count is constrained to 1–3 and every hop must be present in order.
- A source merchant must have at least three confirmed fulfilled sales for the canonical product. Its horizontal entitlement cap is three per canonical product and restock epoch; a source at the cap remains in route evidence but is removed from the beneficiary subset.
- The horizontal pool is split equally among eligible distinct source merchants. Minor-unit remainder goes to the referral surplus classification; the executor is not reintroduced as a fallback beneficiary.
- The settlement writer stores the first outgoing receiver as each beneficiary's scalar target and retains every source/receiver role in the append-only route-participant evidence relation.

### Writer safety boundary

The referral settlement writer accepts only a merchant actor matching the fulfilled order's executing merchant, requires a held `reserved` referral reserve with exact allocation/order/currency/component identity, derives attribution server-side, constructs deterministic ledger facts, commits them atomically, and reads the persisted rows back against the expected set. Its successful result means held accounting settlement only. It does not release reserves for payout, mark rewards payable/paid, transfer funds, or authorize production execution.

### Reconciliation disposition

The architecture branch's referral semantics are consistent with the recorded owner decisions and should be preserved as a domain unit during any future selective integration. The three referral/agent tests found on `main` are not portable evidence: the main referral-writer test references a writer absent from main, while the architecture branch has the corresponding writer and its own 25,866-byte SQLite regression test. The two main verifier tests also reference absent verifier modules/migrations on both inspected refs. Do not cherry-pick these tests alone or infer that their dependencies are implemented. Any integration must move each implementation, its full migration prerequisites, tests and CI harness together after exact-head test proof.

No referral policy, reward amount, reserve state, payout state, or production database was changed during this semantic audit.

### Exact-head status refresh — 2026-11-17

- Architecture review commit `d6b583955aac3ba0e49df36d5f68414a5eff1097`: CircleCI `ci/circleci: verify` is **pending**, not passed.
- Main HEAD `bd7f6a834b3f740dc40969461a0b5c6925824135`: CircleCI reports **success**, but the three test/source dependency mismatches in section 16 remain unresolved and the job log/test discovery could not be inspected.
- Latest compare snapshot: architecture branch 7,701 commits ahead of main; main 60 commits ahead; merge base unchanged at `b1e08979cee61f11e893c2d81a5cc980ea30956b`.

Do not infer architecture-branch acceptance from main's green status. Do not mark the architecture review commit as tested until its own pending check completes.

## 18. Verifier-test provenance boundary across both compared refs

The directory check was extended to the architecture branch, not only `main`:

- Neither `main` nor the architecture branch contains `src/lib/agents/`.
- Neither compared migration tree contains the verifier credential/envelope/quarantine/allocator migration files named by the two main verifier tests.
- The architecture branch does contain `src/lib/ai/` (30 modules) for the AI task/control plane, but that is a separate subsystem and does not satisfy imports for the missing `src/lib/agents/*verifier*` modules.
- The architecture branch does contain `src/lib/commerce/referral-settlement-writer.ts` and its full 25,866-byte SQLite test; `main` contains the corresponding test but not the writer.

This separates the provenance cases:

1. Referral-writer test: likely a test copied to `main` without its implementation, while the implementation and broader test suite remain on the architecture branch. This is a path-level inference from the compared trees, not proof of the commit's intent.
2. Verifier tests: neither compared branch contains their implementation or migration prerequisites. They are currently orphaned test artifacts in the repository's two inspected lines. Their source branch or intended implementation cannot be inferred from these trees.
3. The green main CI status cannot establish that these tests are valid or executed. The exact job's checkout and test discovery remain the required evidence.

Do not manufacture the missing verifier subsystem by extrapolating from test names, and do not treat the separate `src/lib/ai/` task-control-plane modules as a substitute. Recover the intended design/implementation from a traceable source or explicitly retire the tests through an owner-reviewed decision after their provenance is established.

## 19. Additional unresolved import inside the main referral planner

A further dependency check found that `main/src/lib/commerce/referral-settlement-plan.ts` imports:

```ts
from "./referral-distribution"
```

but `main/src/lib/commerce/` contains only `referral-settlement-plan.ts` and `retroactive-descendant-family-ids.ts`. The imported `referral-distribution.ts` is absent. The corresponding test `tests/referral-settlement-plan.test.ts` imports the planner, so this is another unresolved module in the configured test graph, not merely an unused file.

The architecture branch contains both the planner and `referral-distribution.ts`, along with the expanded merchant-only path model and its tests. Main's planner is the earlier/smaller single-ancestry contract and cannot be paired with the architecture writer or architecture tests without an explicit contract migration. The minimal missing-file list on main therefore includes at least:

- `src/lib/commerce/referral-distribution.ts` (required by the main planner);
- `src/lib/commerce/referral-settlement-writer.ts` (required by the main SQLite writer test);
- six `src/lib/agents/*verifier*.server.ts` modules (required by the main verifier test).

The corresponding verifier migration prerequisites are also absent. This means the main test dependency problem affects both planner and writer paths in addition to the verifier tests. Keep the CI integrity gate open until every test import/read dependency resolves on the exact checkout and the configured test command is observed running.

## 20. Strengthened 0207 capability-registry parity regression

The previous D1 smoke review identified that the local harness searched the final SQLite trigger definitions for the nine capability IDs and seven resource types, but the test-level migration inventory stopped at `0206`. The 0207 migration was separately inspected and its mappings matched the current registry, but the test did not enforce exact ID-to-operation and ID-to-resource pairs.

A regression improvement was committed in `tests/ai-d1-smoke-contract.test.ts` at `737e307fdfae2b75438b5f85bda86d538e83cd9a`:

- The test now reads `0207_ai_execution_plan_capability_registry_parity.sql` directly.
- Expected mappings are derived from `listAgentCapabilities()`, not duplicated as a second hand-maintained list.
- It compares the complete capability-to-operation mapping set and capability-to-resource mapping set against the SQL trigger CASE expressions, so missing, extra or incorrectly paired mappings fail the test.

This is a test-only change. Bun is not installed in the current review environment, so it has **not** been run locally. CircleCI for exact commit `737e307fdfae2b75438b5f85bda86d538e83cd9a` was **pending** at the last status check. Do not mark this regression as passing until that exact check completes.

### Follow-up — include 0207 in the migration-family test inventory

Commit `9613331b81d17213c6358ef7f185484a0a4eb207` extends the AI migration scan pattern from `0206` through `0207`, so the general required-trigger inventory now includes the parity migration as well as the two registry-derived exact mapping assertions. CircleCI for this exact follow-up commit is **pending**. The previous test-only commit `737e307fdfae2b75438b5f85bda86d538e83cd9a` introduced the direct file read and registry-derived mapping comparisons; `9613331` completes the migration-range inclusion. Neither has been locally executed.

## 22. Correction and expanded AI migration-test coverage inventory

A deeper read of `tests/ai-execution-plan.test.ts` found coverage that should be distinguished from the shell D1 harness:

- It already contains a focused 0207 upgrade fixture: applies 0186/0187/0192/0195/0196/0197, confirms the legacy capability trigger bodies omit the newly registered merchant-directory capability, applies 0207, and confirms both trigger definitions are replaced.
- It already iterates every `listAgentCapabilities()` entry and verifies the database accepts its exact registered operation/resource pair after 0207.
- It already checks that each registry mapping appears in the migration text.

Therefore, the earlier wording in section 20 that implied no test enforced the expected ID-to-operation/resource pairs was too broad. The existing execution-plan test enforced presence of every expected pair and covered the specific 0207 upgrade; it did not assert that the SQL contained **only** the registered pairs (i.e., it did not reject additional stale/unauthorized mapping entries). The new `ai-d1-smoke-contract.test.ts` assertions strengthen that boundary by extracting both CASE mapping sets and requiring exact set equality with the live TypeScript registry. The 0207 file is also now included in that test's AI migration-family scan.

The remaining upgrade gap is broader: the local D1 shell harness still validates a clean full-chain install and second-apply no-op, while the existing unit fixture validates this specific 0207 trigger replacement. Neither is a comprehensive upgrade fixture for every supported pre-existing D1 baseline or proof of production migration history. This distinction supersedes any broader interpretation of the earlier section 12 note.

## 23. AI control-plane boundary versus the orphan verifier tests

The architecture branch's `src/lib/ai/` is a distinct, bounded read/prepare control plane:

- The capability registry currently defines nine capabilities: eight read capabilities and one supplier-workspace prepare capability. Every capability has `executionEnabled: false`.
- The SQL plan guards independently bind capability IDs to their allowed read/prepare operation and resource type, and bind each step to the persisted task capability grant and resource scope.
- `AI_ACTION_COMMANDS` is intentionally empty. A string `actionType` cannot authorize a write.
- `authorizeAiTask` accepts only an authenticated human principal matching the session; agent principals are denied until a separately verified delegation identity exists.
- Plan persistence and readiness derivation are declarative only. There is no scheduler/dispatcher path authorized to execute commerce commands, move money, release reserves, publish, deploy, or mutate owner policy.

The main-branch verifier tests concern a separate external verifier-credential subsystem under the absent `src/lib/agents/` path. They must not be treated as tests of the current `src/lib/ai/` task control plane, nor should the latter be relabeled as implementing verifier authentication. A future verifier integration needs its own threat model, credential issuance/rotation/revocation and encrypted secret lifecycle, D1 schema, exact authorization boundary, and full test/CI evidence. It must remain separate from the currently empty domain-command registry unless a later owner-approved architecture explicitly connects them.

This boundary preserves the current safe product posture: the AI can perform authenticated, scoped read/prepare workflows, but it cannot dispatch state-changing business commands.

## 24. Local D1 smoke now verifies exact applied mapping pairs

The local-only `scripts/test-d1-local.sh` was strengthened at `8c08661b42351db7a0844d01a64f8663dc125f4f`:

- The post-migration query reads the actual `sqlite_master.sql` for both execution-plan guards.
- It now requires each exact capability-to-operation pair and each exact capability-to-resource-type pair, rather than checking the capability IDs and resource names independently.
- The test contract in `tests/ai-d1-smoke-contract.test.ts` now asserts that the shell harness contains the complete pair checks derived from the TypeScript registry.

The combined follow-up is on the architecture branch at test commit `15a8c60f4af1a1f1217ecec50c2929179250ac72`; CircleCI was **pending** at the last exact-commit check. The harness remains bound to the local test-only Wrangler config and `--local`; no remote or production D1 operation was added or run.
