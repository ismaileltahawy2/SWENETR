# SWENETR Cleanup Baseline — 2026-10-24

## Purpose

Establish a conservative, evidence-based cleanup baseline before changing implementation files. This is an inventory, not a claim that the repository is fully validated. Keep historical records and tests; do not delete files merely because they appear old.

## Snapshot inspected

- Repository: `ismaileltahawy2/SWENETR`
- Base branch: `main`
- Base commit: `bedbc9c180c4cce0c6e31025799b22cc4d96746a`
- Recursive Git tree: 764 entries; GitHub reported `truncated: false`.
- Current root documentation includes `README.md`, `AGENTS.md`, and `design-brief.md`.
- The `docs/` directory currently contains:
  - `COMPREHENSIVE-AUDIT-2026-10-18.md`
  - `REPOSITORY-STATUS.md`
  - `SAFE-HOSTING-NEXT-STEP.md`
  - `SWENETR-MASTER-PLAN.md`
  - `audits/2026-10-19-readiness-audit.md`
- The inspected `main` tree lists `.github/workflows/verify.yml`, but does not list `.circleci/config.yml`. CircleCI has been used on other branches; CI configuration must be compared across active branches before treating this as a deletion or restoration task.
- The inspected `migrations/` directory contains `0001_init.sql`, `0002_commerce_core.sql`, `0003_rate_limits.sql`, and `0004_storefront_taxonomy_feedback.sql`. No duplicate numeric prefix was observed in this four-file snapshot; this is not a whole-history migration audit.

## Findings and actions

### CLEAN-001 — Status documentation is stale relative to current work

`docs/REPOSITORY-STATUS.md` identifies its last update as 2026-10-18 and includes historical build/CI observations. Preserve it as a dated record until its claims are reconciled against current evidence. Future edits should clearly separate historical checkpoints from current verified status.

### CLEAN-002 — Master plan contains dated status and hosting language

`docs/SWENETR-MASTER-PLAN.md` labels its release/status checkpoint as 2026-10-18. Treat these claims as historical until revalidated against the current repository and the owner's latest constraints. Do not silently erase project history or reinterpret past hosting actions as current approval.

### CLEAN-003 — Triage and execution registers are not present in the inspected main tree

The previously discussed `docs/ERROR-TRIAGE.md` and `docs/EXECUTION-REGISTER.md` were not found in the recursive tree for the base commit. They may exist on another branch. Compare branch histories and select a canonical, non-conflicting version before adding or merging either file; do not create competing registers blindly.

### CLEAN-004 — CI branch alignment needs verification

The base tree has a GitHub Actions workflow file but no root `.circleci/config.yml` or `.circleci/` path in this snapshot. Since the project is currently using CircleCI for validation, inspect the active CircleCI branch/configuration and compare it with `main` before any CI-file cleanup. Do not re-enable GitHub Actions as the active validation path without an explicit decision and resolved account restrictions.

### CLEAN-005 — Duplicate/unused code has not yet been proven

A tree listing alone cannot establish that source files are duplicate, unused, safe to delete, or behaviorally equivalent. Before deleting or consolidating code, search imports/references, inspect package scripts and workspace configuration, and run the relevant tests. Keep tests, migrations, audit records, and security/financial evidence unless a verified replacement and retention rationale exist.

## Cleanup sequence

1. Compare active branches and their CI configuration; record the canonical validation path.
2. Reconcile the triage/execution registers across branches without losing findings or history.
3. Update status documentation only with dated, evidence-backed claims.
4. Identify duplicate files using content hashes and reference/import searches.
5. Make small, isolated changes on this cleanup branch; validate with the available free CircleCI path where applicable.
6. Do not treat a historical failed run as a current failure if later commits passed, and do not treat a later pass as proof that unrelated checks passed.
7. Do not change commission rules, financial calculations, migrations, security gates, or production data as part of generic cleanup.

## Current validation state

This baseline document was created from GitHub tree and file metadata. No application tests, typecheck, build, database migration, or end-to-end test was executed by this inventory. Those checks remain unverified until an actual CI result is inspected.
