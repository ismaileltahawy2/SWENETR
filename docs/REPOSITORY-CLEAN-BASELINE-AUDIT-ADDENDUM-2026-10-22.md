# Repository Clean-Baseline Audit — Follow-up Addendum

Date: 2026-10-22
Branch reviewed: `fix/fulfillment-ledger-invariant`
Status: source inspection only; no test, install, or build command executed.

## Confirmed findings

1. The repository contains both `.circleci/config.yml` and `circleci/config.yml` on the reviewed branch. Their fetched contents and blob SHA are identical (`9566775f7eb3562b6ff03501eb19c33f944374f0`). The canonical CircleCI path is `.circleci/config.yml`; the duplicate should not be deleted until branch-specific references and the CircleCI project config-path setting are confirmed.
2. The CircleCI job installs Bun, runs frozen install, UI/adaptation checks, typecheck, tests, then the production build. It only runs `build:cloudflare` when `CIRCLE_BRANCH=fix/fulfillment-ledger-invariant`; other branches explicitly skip that build. Confirm this matches the intended review/deployment workflow.
3. `.github/workflows/verify.yml` includes `main` in its `pull_request.branches` filter. That filter selects the PR base/target branch, not the source/head branch, so PRs opened against `main` are covered regardless of the source branch name. The earlier concern that the fulfillment branch was omitted from this list was incorrect. Push events still ignore changes limited to `docs/**` and `README.md`. GitHub Actions quota was previously reported exhausted; no new workflow run was started or observed in this review.
4. Root `package.json` still names the package `tanstack_start_ts`. Treat renaming as a coordinated, low-priority cleanup only after checking tooling/workspace implications; do not edit the lockfile independently.
5. `scripts/verify-install.mjs` is a postinstall recovery guard for selected missing Zod files. It resolves the installed package path, removes the resolved package directory if sentinels are missing, then retries `bun install --frozen-lockfile` once with a recursion guard. This is scoped to dependency installation, not tracked source files, but it should be tested in a disposable environment before relying on it.
6. `AGENTS.md` explicitly says this is a website template, warns not to delete unused Higgsfield scaffold files, and says vendored `app/packages/` snapshots must not be edited/deleted. It also specifies required completion checks: `bun run typecheck` and `bun run build`. These constraints override cleanup-by-filename; no unused files should be removed without reference and template-contract checks.

## Next safe actions

- Confirm CircleCI project's configured config path and whether both CircleCI files are referenced before removing the duplicate.
- Repair PR-trigger coverage in a review-only change when CI capacity is available; preserve push/manual triggers.
- Run install/check/typecheck/test/build in an isolated runner, recording each result separately. No result should be described as passing until execution output exists.
- Continue reviewing package workspace metadata, tracked-file inventory, secret-risk indicators (without printing secret values), and the commerce transaction edge cases already listed in the main audit.

## Safety status

No deployment, database migration, production data change, branch merge, or file deletion was performed as part of this addendum.