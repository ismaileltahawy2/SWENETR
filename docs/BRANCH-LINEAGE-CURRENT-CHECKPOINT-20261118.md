# SWENETR — Branch Lineage Current Checkpoint

**Date:** 2026-11-18  
**Repository:** `ismaileltahawy2/SWENETR`  
**Working branch:** `docs/core-architecture-boundary-map-20261114`  
**Exact inspected HEAD:** `d9b74c198c482e54aefb33419f5e0af7864e5818`

## Exact comparison snapshot

GitHub compare of `main` (base) against the working architecture branch (head) reports:

- Status: `diverged`.
- Architecture branch ahead: 7,717 commits.
- Architecture branch behind: 60 commits.
- Merge base: `b1e08979cee61f11e893c2d81a5cc980ea30956b`.
- Compare endpoint reports a broad file set spanning CI, architecture and recovery documentation, commerce APIs and financial attribution, routes, migrations, and tests.

These are GitHub compare counts for the refs at this checkpoint. They are not a merge plan, proof that all 7,717 commits are unique useful work, or proof that the branch can be safely rebased. The compare response is large and should be decomposed by domain and exact path before integration.

## Exact-head verification state

The combined status for inspected HEAD `d9b74c198c482e54aefb33419f5e0af7864e5818` reports:

- `ci/circleci: verify`: **pending**.
- CircleCI target: https://app.circleci.com/workflow/4b3a4174-be96-4c87-8d91-3b4f6eb86172/job/e5610b7c-f04a-4058-838d-7982552c08cd

Pending is neither success nor failure. No local Bun or Wrangler D1 execution is claimed by this checkpoint.

## Current architecture implications

1. Keep the working architecture branch isolated while the canonical-lineage question remains unresolved.
2. Do not merge, rebase, cherry-pick, force-push, or bulk-copy files between `main` and the architecture branch.
3. Treat same-path differences in `src/lib/api/commerce.functions.ts`, referral settlement planners/writers, migrations, CI configuration, routes, and their tests as semantic contract differences. File size or commit counts cannot decide authority.
4. Build a path-level overlap inventory grouped by domain and risk. For each candidate transfer, record source SHA, destination path, behavior to preserve, required regression tests, migration-order implications, and rollback approach.
5. Reconcile commerce/financial attribution and migration ownership before AI task-control-plane or UI integration, because these domains have cross-branch schema and runtime coupling.
6. Only after the path map is reviewed should a disposable integration branch be used for exact-head tests and CI. The canonical branch and integration direction remain an owner decision.

## Safety boundary

This is a documentation-only checkpoint. It does not authorize or perform branch topology changes, migration execution, database access, financial behavior changes, merge, deployment, or public publication. Production D1 backup/restore readiness remains a separate gate and is not established here.
