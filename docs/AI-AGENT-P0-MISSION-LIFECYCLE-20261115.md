# AI Agent Platform — Mission Lifecycle Guard

**Date:** 2026-11-15  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Pure transition guard and regression tests added; exact-head CI pending.

## Implemented

Added `src/lib/agents/mission-state-machine.ts` with the mission lifecycle:

`draft → planned → authorized → running → succeeded | partially_succeeded | failed | cancelled | needs_human_review`

The guard enforces:

- A validated plan before entering `planned` or `authorized`.
- A current policy allow decision before authorization and again before execution.
- Valid approval evidence when policy returns `needs_approval`.
- A created dispatch before entering `running`.
- Terminal child-task evidence before success, partial success, failure, or final cancellation.
- Exact task-count conservation: succeeded + failed + cancelled + active = total.
- Explicit cancellation request; running missions cannot become cancelled while child tasks remain active.
- Explicit human-review requirement and resolution before resuming authorization.
- No transitions out of terminal mission states.

Added `tests/agent-mission-state-machine.test.ts` for positive and negative lifecycle transitions, missing policy/approval/dispatch evidence, task aggregation, cancellation, human review, malformed task summaries and terminal-state immutability.

## Boundary

This is a pure validation layer, not a mission orchestrator or persistent state machine. It does not authenticate actors, create plans, persist transitions, dispatch workers, cancel remote tasks, validate approval signatures, or write audit records. The server-side orchestrator must perform those operations transactionally and append audit evidence before treating a transition as committed.

No new migration, database write, queue, Worker binding, commerce function, financial ledger, external effect, deployment, or public release was added.

## Verification

Exact-head CircleCI must be checked after the final commit. Local Bun tests/typecheck were not run in this workflow.
