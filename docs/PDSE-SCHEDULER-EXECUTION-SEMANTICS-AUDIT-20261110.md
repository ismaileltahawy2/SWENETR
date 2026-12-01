# PDSE Scheduler Semantics and Future Executor Safety Audit

Date: 2026-11-10
Branch: `docs/parallel-development-engine-20261110`
Status: static analyzer/test audit; advisory-only; no executor authorization

## Executive finding

The current analyzer is safe as a read-only dry-run because it emits `execution_authorized: false` and `write_operations: false`, has no branch/agent/production writer, and its current tests assert these hard-false values on representative plans.

However, the per-item `execution_status` labels describe planning and contract gates, not a complete execution-authorization state machine. The label `planning_only` can appear for a manifest whose owner approval is merely `proposed`, whose risk tier is R3/R4, or whose sensitive actions require separate authorization. Those conditions are represented in `human_gates`, while item-level statuses may still say `planning_only`. This is not an active execution vulnerability in the current read-only analyzer; it is a future-consumer ambiguity that must be closed before any executor or automation is introduced.

## Evidence from current implementation

- `buildImpactPlan()` marks `approvalRequired` and adds an owner-approval human gate, but does not map that condition to each workstream/work-package `execution_status`.
- R3/R4 and sensitive actions add human gates, but do not change per-item `execution_status`.
- Workstream and package statuses are currently limited to dependency-blocked, contract-blocked, and `planning_only`.
- The plan-level `execution_authorized` and `write_operations` values are always literal false.
- The CLI only reads a manifest, validates/plans, and writes JSON to stdout. No execution dispatch exists.
- Current tests cover representative hard-false outputs, dependency blocking, contract blocking, terminal approval and sensitive-action human gates. They do not assert the item-level status semantics for proposed approval + R3/sensitive actions.

## Required interpretation (current version)

1. `planning_only` means only that a proposed planning/review item is represented in the dry-run graph. It must never be interpreted as ready, approved, dispatchable or executable.
2. `state` supplied in a work package (including `ready`, `in_progress`, `coded`, `tested`, `reviewed`, or `accepted`) is user-authored manifest data, not verified execution evidence.
3. A manifest's `owner_approved` status is approval of the change record only; it does not authorize sensitive actions, implementation, finance writes, branch creation, payout, merge or deployment.
4. `human_gates` are blocking conditions, not informational warnings.
5. Any consumer must require both a separately approved execution policy and a distinct, scoped authorization record. Neither currently exists in this PR.

## Future contract required before executor work

Do not add an executor yet. Before any future dispatch capability, freeze a separate execution contract with:

- explicit work-package class: `planning`, `review`, or `implementation`;
- separate approval state for change approval, package acceptance, and execution authorization;
- item-level eligibility enum with fail-closed states such as `blocked_owner_approval`, `blocked_sensitive_action_authorization`, `blocked_contract`, `blocked_dependency`, `review_only`, and `authorized_for_scoped_execution`;
- a machine-readable authorization record scoped to package ID, repository, branch, exact base/head SHA, permitted paths/actions, expiry, actor and approver;
- deny-by-default policy for financial policy, entitlement, ledger/reversal, currency activation, reserve release, settlement/payout, production data, secrets, merge, deployment and public exposure;
- immutable audit evidence and idempotent dispatch identity;
- cancellation/revocation and stale-head invalidation rules;
- tests proving every missing/expired/mismatched authorization fails closed and that no sibling package inherits authority.

The future executor must not derive authority from a package's `state`, a manifest's owner approval, a frozen contract alone, or a successful CI check.

## Test additions required before that future work

- Proposed approval + R3 + sensitive actions: every package remains non-dispatchable.
- Owner-approved + R3 + sensitive actions: still non-dispatchable without a separate authorization record.
- Frozen contracts + unresolved dependency: still blocked.
- Frozen contracts + owner-approved: still non-dispatchable while global execution authorization is false.
- Work-package state `ready` / `accepted`: no authorization implication.
- Exact-head change after approval/CI: stale authorization invalidated.
- Mixed package graph: authority never propagates between packages.
- Terminal rejected/superseded manifest: no workstream/package output.
- Machine-readable plan schema: consumers reject unknown or missing authorization fields rather than assuming defaults.

## Scope and boundary

Static review of `scripts/pdse-impact-analyzer.mjs`, `schemas/change-manifest.schema.json` and `tests/pdse-impact-analyzer.test.ts`. This audit does not claim an exploit or current execution path. It identifies a semantic contract gap to close before any executor exists.

Documentation only. No analyzer, schema, test source, manifest, automation, branch creation, agent dispatch, runtime, financial state, UI, payout, reserve release, merge or deployment changed. `execution_authorized` and `write_operations` remain false.


## Regression coverage extension — 2026-11-10

The analyzer's blocked-package closure already propagates from explicitly blocked/superseded/rejected packages through dependent packages until the chain reaches a fixed point. The prior regression covered only one dependent level. The test now includes a second-level dependent and verifies that the human gate lists the complete chain, while an independent package remains planning-only. This is test coverage expansion, not a runtime behavior change. Exact-head CI for `65b7d2eb646cae03a9267bc5a0bd6dbc9caea55d` was pending when this note was prepared.


## Authorization status fail-closed correction — 2026-11-10

### Finding
The analyzer already emitted human gates for unapproved changes, R3/R4 risk, and sensitive actions. However, those gates did not affect `scheduling_status`, workstream `execution_status`, or work-package `execution_status`. A consumer that relied on item status rather than reading every human gate could misinterpret `planning_only` as eligible for downstream scheduling.

### Correction
The planner now applies an explicit authorization block to all workstreams and work packages, with explicit precedence: unresolved change dependencies first; then declared terminal/blocked package state and transitive package blockers; then authorization blockers (`blocked_until_owner_approval`, `blocked_until_explicit_risk_authorization_and_independent_review` for R3/R4, or `blocked_until_sensitive_action_authorization`); then contract blockers. This preserves the most specific package-level reason while still failing closed globally.

The same block is reflected in overall `scheduling_status`. The existing hard-coded `execution_authorized=false` and `write_operations=false` remain unchanged. Owner approval alone never clears R3/R4 or sensitive-action gates. This remains an advisory dry-run; no mechanism to grant these authorizations or execute tasks has been added.

### Evidence status
Regression tests were added for proposed approval, R3 risk, and sensitive actions. The tests are authored but require exact-head CI and a full Bun suite run before being called verified.


### Status precedence refinement

A follow-up review preserved explicit package-level blockers ahead of global authorization gates: unresolved change dependencies take precedence, followed by the package's own blocked/terminal state and transitive dependency blockers, then owner/risk/sensitive authorization gates, and finally contract freeze. This avoids masking a package's terminal state with a generic authorization reason. Commit: `2c90e9dfb79222ae4bbbc43c5fdee0b988147075`.
