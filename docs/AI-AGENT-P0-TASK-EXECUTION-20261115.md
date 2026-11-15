# AI Agent Platform — Task Dispatch and Execution Lease Guard

**Date:** 2026-11-15  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Pure task-transition guard and regression tests added; exact-head CI pending.

## Implemented

Added `src/lib/agents/task-execution-state-machine.ts` with deterministic task lifecycle guards for:

- Policy evaluation and explicit approval evidence before dispatch preparation.
- Capability revalidation and a concrete dispatch identity before dispatch.
- Worker workload identity and dispatch-ID matching, plus lease acquisition before claim.
- A persisted execution-start boundary before running.
- Lease-valid, validated results before success; recorded failures/abstentions before their terminal states.
- Separate dispatch-deadline expiry before claim and lease expiry after claim; running work is never marked expired by this guard.
- Routing unknown running outcomes to human review rather than assuming failure or replaying.
- Explicit cancellation and effect reconciliation before cancelling running work.
- Immutable terminal task outcomes.

Added `tests/agent-task-execution-state-machine.test.ts` for the positive and negative transition paths, including forged workload identity, missing/expired lease, missing execution-start evidence, invalid policy values, unknown outcomes and cancellation.

## Boundary

This module does not create dispatch records, acquire/renew leases, run heartbeats, start workers, execute tools, persist state, or resolve external effects. Those operations require an atomic server-side runtime and a D1/Worker concurrency test. In particular, a lost acknowledgement or unknown external outcome must be reconciled from authoritative state; this pure guard does not make retries safe.

No queue, new binding, migration, production database write, commerce/financial action, deployment or public release was added.


## Task transition correction (2026-11-15)

The task state machine now allows an explicit policy deny to reach the terminal `denied` state. Tasks placed in `needs_human_review` are no longer stranded: a reviewed task may be re-dispatched only after an explicit resolution, renewed policy allow/approval, capability revalidation and a new dispatch identity; it may fail or cancel only after effect reconciliation. See `src/lib/agents/task-execution-state-machine.ts` and `tests/agent-task-execution-state-machine.test.ts`.
