# SWENETR AI Client/Server Bundle Isolation Contract — Pass 20 (2026-11-14)

## Change

Added `scripts/verify-ai-client-server-boundary.mjs` and package command `bun run check:ai-client-server-boundary`. CircleCI now runs this check immediately after the production `bun run build`.

The verifier:
- requires generated JavaScript in both `dist/server` and `dist/client`;
- requires AI persistence table markers in server output;
- rejects AI persistence table names and selected ledger mutation function names in client output.

The guarded server-only markers include the seven AI control-plane tables and ledger functions for task creation/transitions, approval recording/consumption, action manifest persistence, execution-plan persistence and task-result persistence.

## What this proves if CI passes

For the exact built artifact, the selected AI persistence implementation markers are present in server output and absent from client JavaScript output. This is stronger than a source import scan alone and creates a repeatable CI gate.

## Limits

- Marker scanning is a targeted bundle contract, not a full semantic dependency graph or secret scanner.
- It does not prove that every server-only symbol is absent from every client asset type (for example source maps or non-JavaScript payloads).
- It does not test actual TanStack HTTP/RPC requests, session equivalence, authorization parity, DTO/error behavior or D1 runtime semantics.
- CI must run on the exact resulting HEAD; the script has not been run locally in this pass.

## Safety

No runtime handler, migration, schema, capability, financial policy, ledger or production data changed. No agent execution was enabled. No deployment or public release occurred.
