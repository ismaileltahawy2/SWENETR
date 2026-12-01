# SWENETR Mission DAG D0 Migration-Sequence and Persistence Boundary Audit

**Date:** 2026-11-16  
**Status:** Repository-source audit complete for the AI task/plan migration family; deployment history and production D1 applied state remain unverified.  
**Branch:** `docs/core-architecture-boundary-map-20261114`

## Executive finding

The current schema already persists immutable task envelopes, optimistic task-state events, one immutable declarative execution plan per task, result evidence, approval evidence and action manifests. The existing plan JSON already supports a bounded DAG of steps inside one task. It does **not** provide a durable mission aggregate or a relational parent/child task/delegation graph across multiple tasks.

The next persistence design must extend the existing authorities rather than create a second task state machine or re-store step dependencies unnecessarily. The existing task ledger remains authoritative for task state; the execution plan remains authoritative for each task's bounded step graph; mission/delegation records should add only cross-task grouping, grant lifecycle and cross-task dependency evidence.

No migration is proposed or applied by this audit.

## 1. Checked-in AI migration lineage

The inspected migration family is:

- `0185_ai_human_approval_one_time_consumption.sql`
- `0186_ai_task_state_ledger.sql`
- `0187_ai_task_state_transition_guards.sql`
- `0188_ai_approval_task_lifecycle_binding.sql`
- `0189_ai_task_result_ledger.sql`
- `0190_ai_task_result_persisted_window_guard.sql`
- `0191_ai_human_approval_evidence_ledger.sql`
- `0192_ai_task_execution_plan_ledger.sql`
- `0193_ai_read_prepare_terminal_success.sql`
- `0194_ai_task_result_output_guard.sql`
- `0195_ai_execution_plan_integrity_guards.sql`
- `0196_ai_execution_plan_capability_resource_guards.sql`
- `0197_ai_execution_plan_sql_shape_guards.sql`
- `0198_ai_read_prepare_expiry_transitions.sql`
- `0199_ai_result_requires_active_task.sql`
- `0200_ai_timeout_requires_expiry_and_no_result.sql`
- `0201_ai_action_manifest_ledger.sql`
- `0201_ai_completed_read_requires_output.sql`
- `0202_ai_completed_read_requires_exact_evidence.sql`
- `0203_ai_task_output_requires_completed_status.sql`
- `0204_ai_success_requires_persisted_result.sql`
- `0205_ai_task_runs_start_queued.sql`
- `0206_ai_persisted_result_completion_only.sql`

The repository currently contains 213 migration SQL files. This is a checked-in tree count, not evidence that all 213 have been applied to any remote D1 database.

## 2. Existing authority boundaries

### 2.1 Task run and state history

Migration 0186 creates `ai_task_runs` and append-only `ai_task_state_events`. The task envelope JSON is immutable; state and version are updated under a transition guard. Migration 0187 enforces legal state transitions, prevents task deletion and requires each state event to match the committed task state/version.

The envelope's `parentTaskId` is JSON data. There is no relational `parent_task_id` column or database-enforced self-reference/tenant-consistent parent link in this migration family. The state event ledger has no delegation grant/revocation lifecycle.

### 2.2 Per-task execution plan

Migration 0192 creates one immutable `ai_task_execution_plans` row per task. Its JSON contains up to 30 steps, each with `dependsOn`. Migrations 0195–0197 add resource-version, unique-step, capability/resource-type, timestamp and SQL-shape guards. The initial 0192 trigger also rejects executable operations and dependency references/cycles.

Therefore, the existing plan is already the per-task step DAG. A new mission-step table must not copy every plan step and dependency as a second editable graph. The cross-task mission layer should reference task IDs and, where needed, stable plan step IDs/digests.

### 2.3 Results and approvals

Migrations 0189–0190 persist one immutable read/prepare result per task and bind it to the persisted task scope and validity window. Migrations 0193–0200 tighten success, output, evidence, active-task and timeout guards.

Migrations 0185/0188/0191 govern human approval consumption and evidence; migration 0201 binds approval to an immutable action manifest. Approval evidence is not a delegation grant and does not authorize the scheduler to dispatch a child task.

### 2.4 Current execution boundary

The TypeScript task/plan ledgers and SQL guards establish persistence and validation, not a multi-agent scheduler. The capability registry remains read/prepare only and execution-disabled. The V2 delegation validator is pure and returns `dispatchable: false`; it does not persist a grant, enforce nonce uniqueness, consult revocation evidence or create a child task.

## 3. Migration prefix collision inventory

The checked-in migration directory has multiple files sharing the same numeric prefix:

- `0116`: stockout receiver / TAHAWY source reservation.
- `0117`: stockout notification status / TAHAWY fulfilled-order claim.
- `0118`: Association TAHAWY remainder / two stockout notification guards.
- `0119`: notification audit guards / TAHAWY source amount.
- `0122`: Association fulfilled-sales rule / referral reserve reclassification.
- `0123`: referral reserve conservation / stockout route real-sales rule.
- `0180`: Association in-stock requirement / referral-tree payout disabled.
- `0201`: AI action-manifest ledger / completed-read output requirement.
- `0202`: AI completed-read evidence / stockout route three-sales rule.

This is an observed filename-prefix collision, not proof of an applied-migration failure. The repository source audit did not establish the exact migration runner's ordering semantics, historical applied filenames, or remote D1 state. Do not rename, renumber, reorder or squash historical migrations as a speculative fix: that can break installations that have already recorded migration names. Before a new migration is authored, inspect the configured migration directory/runner version and deployment history, and confirm the next unique filename convention against the actual release process.

## 4. D3 design consequences

1. Keep `ai_task_runs` and `ai_task_state_events` as the only authority for task state.
2. Keep `ai_task_execution_plans` as the only persisted per-task step DAG.
3. Add a mission aggregate only if mission-level immutable requester/tenant/policy/root-task/digest identity cannot be derived safely from existing records.
4. Represent cross-task dependency edges separately from per-task plan dependencies. Edges must identify mission, predecessor task (and optionally predecessor plan-step), successor task (and optionally successor plan-step), required outcome and immutable edge digest.
5. Represent delegation as a separate immutable parent-task/child-task grant, with append-only grant/revoke/expire/deny events. Do not make a mutable `revoked` flag the sole evidence.
6. Enforce one parent per child in the initial model and tenant equality at the database boundary. A child task's JSON parentTaskId must match the relational delegation record.
7. Bind grant and child creation to a single atomic D1 admission boundary: child task row + initial queued event + grant row + grant event + mission membership/step reference + cross-task edges. The transaction must fail as a whole on duplicate task, nonce, grant, mission-step or edge identity.
8. Do not write a second authoritative mission status. Derive mission status from authoritative task states, persisted results, dependency outcomes and grant/revocation events.
9. Revocation, parent cancellation/expiry and terminal failure must prevent new child admission. A race must be decided at the authoritative database boundary, not from a stale in-memory validation.
10. Preserve current V1 records and semantics. V2 records must be explicitly versioned; no silent reinterpretation or migration rewrite of V1 JSON.

## 5. Open questions requiring evidence before migration

- Which exact D1 migration runner/version is used by local, preview and production workflows, and how does it order same-prefix filenames?
- Which migration filenames are recorded as applied in each environment? This cannot be inferred from the checked-in tree.
- Is `ai_task_runs` intentionally shared with the existing action-manifest/execute-task workflow, and what migration compatibility constraints do deployed databases impose?
- Should mission membership reference the existing plan row and its digest, or allow a mission root task without a plan? The schema must state this explicitly.
- What is the authoritative source for agent registration/authentication and role snapshot? The V2 requester field is a binding input, not authentication by itself.
- What is the exact revocation/expiry event policy for already-created children, in-flight read/prepare work and immutable completed results?

## 6. Recommended next sequence

- **D0:** checked-in migration family and source boundaries audited in this document.
- **D1:** existing per-task DAG readiness helper and tests already exist; validate exact-head CI and keep readiness derived from persisted outcomes only.
- **D2:** V2 pure grant contract exists; close remaining review findings without changing V1.
- **D3a:** verify migration runner ordering and environment-applied history; inspect complete trigger inventory for the selected tables.
- **D3b:** finalize minimal cross-task mission/delegation schema and trigger matrix, including atomic admission and revocation races.
- **D3c:** only after review, author a uniquely ordered migration and focused SQLite/D1-adapter tests. Do not apply it to hosted/production D1 without explicit approval.
- **D4:** scheduler remains out of scope until D3 persistence and atomicity are proven.

## 7. Verification and non-claims

This document is based on checked-in migration and TypeScript source inspection. No migration was created/applied, no database was mutated, and no local tests were run by this audit. Production/preview D1 migration history remains unknown. Existing CI status is reported separately against the exact current commit.


## Local D1 harness cross-check — 2026-11-16

A follow-up inspection found `wrangler.d1-test.jsonc` and `scripts/test-d1-local.sh`. The isolated harness pins a test-only database label and all Wrangler D1 commands to `--local`; it applies the migration directory twice, lists the migration ledger, then checks that every checked-in migration filename is recorded in `d1_migrations`. This exact-name ledger assertion is designed to detect a skipped migration even when numeric prefixes repeat.

The repository's standard `verify.yml` workflow runs `bun run test`, typecheck and builds, but does not call `bun run test:d1:local`. The local D1 harness is a separate package script. It was inspected, not executed in this audit. Therefore duplicate-prefix ordering/ledger behavior is not yet empirically verified by this work slice. A safe next verification is the isolated local harness on the exact branch HEAD; its success would prove fresh local migration application and idempotency only, not hosted/production D1 state or behavior.


## Wrangler version and migration-ordering follow-up — 2026-11-16

- Confirmed `package.json` pins Wrangler `4.151.1` and `bun.lock` resolves the same version.
- Upstream workers-sdk issue #13568 documented a migration-file ordering defect in an older Wrangler line; a maintainer comment on the issue states the ordering fix was included from 4.80.0. The project's pinned version is newer than that stated fix.
- This narrows the earlier ordering uncertainty: duplicate numeric prefixes are not, by themselves, evidence that this repository's current pinned Wrangler will apply migrations out of order. It does not prove the exact checked-in directory order or the local D1 ledger result for this branch.
- The isolated harness remains the acceptance test: run it on the exact branch HEAD, confirm first application order, second application no-op, and exact filename equality with `d1_migrations`. It has not been executed in this work slice.
- References: Cloudflare D1 migration docs (https://developers.cloudflare.com/d1/reference/migrations/); upstream ordering issue/resolution discussion (https://github.com/cloudflare/workers-sdk/issues/13568).
