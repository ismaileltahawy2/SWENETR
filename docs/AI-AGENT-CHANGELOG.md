# AI Agent Changelog

## 2026-11-15 — Durable execution lifecycle hardening

- Added migration 0222 to persist the actual execution-start timestamp and enforce the dispatch, child, parent, and active-claim chain at the database boundary.
- Hardened `startMissionChildExecution` to revalidate the full durable authorization chain at the start instant.
- Added migration 0223 to block completed/failed settlement while prepared external effects lack outcome receipts or required reconciliation evidence.
- Bound execution lease reservations to the exact active dispatch claim and its expiry in the service query and migration 0224.
- Added migration 0225 requiring effect intents to be timestamped at or after the persisted execution start.
- Added migration 0226 requiring terminal execution timestamps to follow the actual persisted start; reserved-before-start expiry remains a separate state.
- Added SQLite regression cases for parent cancellation, claim expiry, overlong reservations, pre-start effect intents, unresolved effects, reconciliation, direct-SQL bypass attempts, and terminal timestamp ordering.
- Updated the AI agent architecture and ecosystem roadmap. No executable trusted handler was enabled; no external effects were invoked; no deployment or merge was performed.

## 2026-11-15 — Server-side read dispatch boundary

- Centralized the four transitional read-only specialist adapters behind a server-owned composition module.
- Routed commerce read capability calls through a server-only wrapper that does not accept a caller-provided handler map.
- Added tests for immutable handler composition, injected-handler rejection, and authorization denial before database access.
- This remains a transitional read-only path and is not the durable mission-child execution path.
