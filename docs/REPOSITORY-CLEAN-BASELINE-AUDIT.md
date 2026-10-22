# SWENETR Repository Clean-Baseline Audit

Status: Initial inventory started; not a completed code audit.
Audit branch: `chore/clean-baseline-audit`
Baseline: `main` at audit start.
Date: 2026-10-22

## Rules
- Preserve the existing repository and production data; do not delete files based only on names or apparent age.
- Do not merge, deploy, apply migrations to production, or expose secrets during cleanup.
- Treat a check as passed only when its actual command completed successfully and the result is recorded.
- Keep changes small, reviewable, and accompanied by regression tests where feasible.
- Separate source migration gaps from defects in code that is already present.

## Confirmed initial findings
1. The root README states that migration of the full application source from Higgsfield is incomplete and that the repository should not be treated as deployable until source, configuration, and platform bindings are migrated and tested.
2. The repository uses Bun workspaces and references local packages under `packages/*`, including `@higgsfield/app-landing`, `@higgsfield/fnf`, `@higgsfield/fnf-react`, and `@higgsfield/quanta`. Their presence and clean installation/build need verification.
3. `.github/workflows/verify.yml` runs frozen Bun install, UI/adaptation checks, typecheck, tests, and build. A workflow file alone is not proof those commands passed.
4. The current review branch `fix/fulfillment-ledger-invariant` is heavily diverged from `main` (GitHub compare reported 207 commits ahead and 15 behind at audit time). Do not merge it wholesale without a commit/file-level reconciliation.
5. The review branch contains duplicate CircleCI configuration paths (`.circleci/config.yml` and `circleci/config.yml`). The native CircleCI attempt previously reported that the expected config was not found; determine the provider's expected path before retaining either config.
6. The review branch contains commerce-related migration, commission allocation, canonical-product identity, and test additions not present on `main` at audit time. These must be reviewed and reconciled intentionally, not copied or discarded blindly.
7. `migrations/0002_commerce_core.sql` includes demo seed products. Verify seed-data policy and ensure demo inventory cannot be mistaken for real merchant inventory.

## Cleanup and verification checklist
- [ ] Inventory all tracked files and classify: application source, generated/build output, dependencies, platform config, migrations, tests, docs, assets, secrets-risk.
- [ ] Compare `main`, active PR branches, and deployment source; identify the canonical application source.
- [ ] Check for accidentally tracked credentials, environment files, customer/merchant data, and build artifacts without printing any secret values.
- [ ] Review package manifests, Bun lockfile/workspaces, scripts, TypeScript/Vite configuration, and platform bindings for consistency.
- [ ] Review migrations in order, foreign keys, indexes, triggers, repeatability, and compatibility with existing data.
- [ ] Review authentication/session handling, authorization, validation, rate limits, and privacy boundaries.
- [ ] Review product ownership, stock/order concurrency, order-state transitions, cancellation, commission allocation, and ledger/payout invariants.
- [ ] Identify duplicate/unused code only with evidence; remove in small commits after checking references.
- [ ] Add or repair regression tests for every confirmed defect.
- [ ] Run install, static checks, tests, and production build in a working environment; record blocked checks separately from failures.
- [ ] Produce a final cleanup summary with files changed/removed, rationale, risks, and exact test results.

## Not yet verified
No claim is made here that the full repository has been scanned, that the application builds, that tests pass, or that production deployment is ready.
