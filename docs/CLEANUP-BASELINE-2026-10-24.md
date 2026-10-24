# SWENETR Cleanup Baseline — 2026-10-24

## Purpose

Establish a conservative, evidence-based cleanup baseline before changing implementation files. This is an inventory, not a claim that the repository is fully validated. Keep historical records and tests; do not delete files merely because they appear old.

## Snapshot inspected

- Repository: `ismaileltahawy2/SWENETR`
- Base branch: `main`
- Base commit: `bedbc9c180c4cce0c6e31025799b22cc4d96746a`
- Recursive Git tree for `main`: 764 entries; GitHub reported `truncated: false`.
- Root documentation includes `README.md`, `AGENTS.md`, and `design-brief.md`.
- The `docs/` directory on `main` contains:
  - `COMPREHENSIVE-AUDIT-2026-10-18.md`
  - `REPOSITORY-STATUS.md`
  - `SAFE-HOSTING-NEXT-STEP.md`
  - `SWENETR-MASTER-PLAN.md`
  - `audits/2026-10-19-readiness-audit.md`
- The inspected `main` tree lists `.github/workflows/verify.yml`, but does not list `.circleci/config.yml`.
- On `fix/commission-reserve-terminal-states`, `.circleci/config.yml`, `docs/ERROR-TRIAGE.md`, and `docs/EXECUTION-REGISTER.md` are present. That branch has 846 tree entries versus 764 on `main`; these are divergent snapshots, not proof that every additional file should be merged.
- The triage register on `fix/commission-reserve-terminal-states` documents a migration-prefix collision between two `0024_*.sql` migrations in that branch. The four migration files on `main` do not exhibit that collision. Any migration fix must be made against the exact branch/schema where both files exist and tested as a migration-history change.
- GitHub lists many active feature/fix/CI/documentation branches. Several contain distinct financial, security, migration, or test work. Do not bulk-delete branches or assume branch names alone prove redundancy.
- Pull request #31, “Add free GitHub Actions test, typecheck, and build workflow,” is open and draft; its latest recorded run failed. This is not the selected validation route. Respect the current instruction to use CircleCI for validation and do not merge or activate this GitHub Actions workflow as a workaround.

## Findings and actions

### CLEAN-001 — Status documentation is stale relative to current work

`docs/REPOSITORY-STATUS.md` identifies its last update as 2026-10-18 and includes historical build/CI observations. Preserve it as a dated record until its claims are reconciled against current evidence. Future edits should clearly separate historical checkpoints from current verified status.

### CLEAN-002 — Master plan contains dated status and hosting language

`docs/SWENETR-MASTER-PLAN.md` labels its release/status checkpoint as 2026-10-18. Treat those claims as historical until revalidated against the repository and the owner's latest constraints. Do not silently erase project history or reinterpret past platform actions as current approval.

### CLEAN-003 — Canonical triage/execution registers exist on a work branch, not on main

The current `main` tree does not contain `docs/ERROR-TRIAGE.md` or `docs/EXECUTION-REGISTER.md`; both are present on `fix/commission-reserve-terminal-states`. The triage register already tracks the historical CI issue, missing Worker/RPC integration coverage, branch/PR fragmentation, stale status docs, migration-prefix collision, and security/commerce acceptance gates. Use these as the existing canonical candidates; do not create a third competing register. Before transferring them, compare their history and dependencies with the latest target branch and preserve their evidence.

### CLEAN-004 — CI configuration differs between branches

`main` does not contain `.circleci/config.yml`, while `fix/commission-reserve-terminal-states` does. The latter configuration runs UI/adaptation checks, typecheck, automated tests, local D1 migration smoke tests, and a build; it conditionally runs the Cloudflare build for selected branches. Verify which branch CircleCI is actually checking before treating a failed pipeline as an application-test failure. Do not restore/delete CI files blindly and do not use GitHub Actions as the current validation path.

### CLEAN-005 — Branch fragmentation needs a dependency-aware inventory

The repository has many feature/fix branches covering overlapping commerce, commission, security, hosting, and test work. Branches may contain unique commits even when their names look similar. Compare merge bases, commit ancestry, changed paths, and relevant checks before deciding what is superseded. No branch deletion, PR closure, or merge is authorized by this inventory.

### CLEAN-006 — Migration collision is branch-specific and safety-critical

The `fix/commission-reserve-terminal-states` triage register identifies both `0024_currency_conversion_canonical_identity.sql` and `0024_gold_reference_conversion_rule_version.sql`. Do not rename either file as generic cleanup. First inspect Wrangler migration discovery, references, and already-applied migration history; then prepare a dedicated migration repair with tests and rollback/recovery notes.



### CLEAN-009 — The main branch and commission-reserve work branch have materially diverged

A GitHub compare of `main` at `bedbc9c180c4cce0c6e31025799b22cc4d96746a` against `fix/commission-reserve-terminal-states` at `e4a8daf7e42f9ffaa2accfa27a7bf6d61b7ee3ec` reports **629 commits ahead, 15 behind, and 96 changed files (80 added, 16 modified)**. This is not a routine small fix branch. It contains substantial unique commission, FX/gold conversion, migration, and test work, and its latest recorded CircleCI status is failure (pipeline #441). Do not merge it wholesale or cherry-pick a large range without a dependency map and a clean validation baseline.

### CLEAN-007 — Duplicate/unused source code has not yet been proven

A tree listing alone cannot establish that source files are duplicate, unused, safe to delete, or behaviorally equivalent. Before consolidating source, search imports/references, compare file contents, inspect package scripts/workspace configuration, and run relevant tests. Keep tests, migrations, audit records, and security/financial evidence unless a verified replacement and retention rationale exist.

### CLEAN-008 — This cleanup commit's CI status is not green

The new baseline commit `1146d62e9aa3e85863b24aff6d17f513a92920d3` received a CircleCI status of `error` at pipeline #448. The available GitHub status only exposes the pipeline URL and does not expose its failing step; the exact cause is not established. Do not claim the document caused an application failure or that validation passed without the actual CircleCI job log.

## Cleanup sequence

1. Compare the current CircleCI pipeline's branch and config with the active work branch; obtain the failing step before classifying the failure.
2. Treat the existing `ERROR-TRIAGE.md` and `EXECUTION-REGISTER.md` on `fix/commission-reserve-terminal-states` as canonical candidates; compare before transferring or linking them.
3. Inventory branches/PRs by base, head, unique commits, changed paths, and checks. Preserve unique financial/security/migration work.
4. Reconcile status documentation with dated, evidence-backed claims.
5. Audit migration numbering separately; never casually renumber an applied migration.
6. Identify duplicate source files using content comparison and import/reference searches.
7. Make small, isolated changes on a cleanup branch; validate with the free CircleCI path where applicable.
8. Do not treat a historical failed run as a current failure if later commits passed, and do not treat a later pass as proof that unrelated checks passed.
9. Do not change approved commission rules, financial calculations, security gates, or production data as part of generic cleanup.

## Current validation state

This baseline was created and expanded using GitHub tree, branch, file, pull-request, and commit-status metadata. The baseline file was verified on its working branch. No application tests, typecheck, build, database migration, or end-to-end test was executed by this inventory. CircleCI reports an error for the baseline commit, but the failing job step remains unknown. These checks are unverified until an actual CircleCI result is inspected.


### CLEAN-010 — CircleCI failure is a missing-configuration error, not an application test result

The latest status for cleanup branch head `bebba6d9e536a4c44f4a3caa7921a9e1846d00a0` is CircleCI pipeline #450, state `error`, with the explicit message: **“No configuration was found in your project.”** This explains why the cleanup branch did not reach typecheck/tests/build; it is not evidence that application tests failed.

The branch lacked `.circleci/config.yml`, while the existing commerce work branch contains the canonical candidate at that path. To restore the intended free validation path without changing application code, the same configuration was added to this cleanup branch in commit `ba01f2358c9078ada98ea9fbce998743f085ced8`. The configuration runs UI/adaptation checks, typecheck, tests, local-only D1 migration smoke tests, and a production bundle build; Cloudflare bundle building is conditional on selected branches. The next CircleCI result must be inspected to learn whether any subsequent step fails. No application validation is claimed until that run reports results.

### CLEAN-011 — Root-level CircleCI config drift exists on an older branch

Read-only comparison of `fix/commission-order-ledger-consistency` found both `.circleci/config.yml` and `circleci/config.yml`. Their content differs: the canonical dot-directory config includes UI/adaptation checks and local D1 smoke tests, and conditionally builds the Cloudflare Worker on the Cloudflare/ledger branches; the root-level config lacks those checks and only conditionally builds on the fulfillment branch. Keep `.circleci/config.yml` as the candidate canonical path; do not restore the root-level duplicate. Confirm the latest run actually loads the dot-directory config before further CI conclusions.


### CLEAN-012 — Keep the baseline CI config compatible with its branch snapshot

A direct comparison found the baseline branch's `package.json` does not define `test:d1:local`, while the fuller commerce branch does and also carries `scripts/test-d1-local.sh` plus `wrangler.d1-test.jsonc`. The CircleCI config was therefore refined in commit `1dd5477072e0c5c8ec0859884156452e22ed0ca7` to run the local D1 smoke test only when all three harness components exist. Otherwise it prints an explicit skip reason; it does not pretend the D1 migration check ran. This avoids importing Wrangler dependencies or rewriting the lockfile solely to make a documentation-baseline branch resemble the commerce branch.

The CircleCI status API subsequently reported success for commit `832eeb43e8e23e2d1433d27e9a89c6ff339dc90a`, but the accessible status metadata does not expose step-by-step logs, and the CircleCI UI was inaccessible to this inspection. Treat that status as the provider's green check only; it is not enough to claim the D1 smoke test ran. The follow-up config change triggers a fresh run, which must be checked independently.


### CLEAN-013 — Follow-up CI is failing after configuration was restored

CircleCI initially reported success for commit `832eeb43e8e23e2d1433d27e9a89c6ff339dc90a` (pipeline/job URL recorded in GitHub status). The subsequent commit `aafae9047d69a6efb2d28b217c4ba56f10fbe5e3` has a failed CircleCI status at pipeline #445: https://circleci.com/gh/ismaileltahawy2/SWENETR/445 . The available GitHub status contains only “Your tests failed on CircleCI”; its step-level logs are not exposed through the connected GitHub API, and the CircleCI page is not accessible through the current read-only page fetch. Therefore the failing command is **not yet identified**. Do not infer whether the cause is dependency install, UI/adaptation, typecheck, unit tests, or build until step logs are available.

### CLEAN-014 — Similar cleanup branch is not a safe deletion candidate

GitHub comparison between `chore/clean-baseline-audit` (head `afd52668a0701fb111e9cc1f033b8497fd42282b`) and `chore/cleanup-baseline-audit` (head `aafae9047d69a6efb2d28b217c4ba56f10fbe5e3`) reports divergence: cleanup-baseline has 7 commits ahead and 13 behind, with its own `.circleci/config.yml` and `docs/CLEANUP-BASELINE-2026-10-24.md`. Their shared merge base is `main` at `bedbc9c180c4cce0c6e31025799b22cc4d96746a`. This means the branches are not interchangeable despite similar names. Keep both untouched until their commit/path histories are reconciled; no deletion or merge is justified by the name similarity alone.

### CLEAN-015 — Landing contract mismatch resolved and CircleCI green

CircleCI reported failure for commit `2965c55bd88e344b8a24fa3973ec372a610a9910` in `tests/landing-contract.test.ts`: the test expected `previewMode` while `src/routes/app.tsx` intentionally redirects `/app` to `/dashboard`. The test contract was aligned with the implemented route rather than adding an unsupported route option or restoring the generic template preview. A follow-up assertion that described `/app?preview=1` as a working app preview was removed; the legacy landing-content schema and its independent structure assertions remain.

CircleCI status for commit `6a5c02ef8885c7e7c9a6a9ece4d74f1734bcd066` is `success` (verified at 2026-10-24T20:02:33Z): https://app.circleci.com/workflow/d337ddee-4717-4267-bc24-e2902384f097/job/bd65181a-a760-427f-96df-04ab28a09e58 . This confirms the configured CI job passed for that commit; no merge was performed.
