# P1 Referral Settlement Writer — Atomic Held-Ledger Contract

**Status:** Implemented and CircleCI-verified on exact head `109a6ad6e58f4a96b3193823f54dfc5494f14650`, including real local Worker/D1 handler tests. No remote D1 deployment, reserve release, payout, or public financial activation.

## Authority and input boundary

The server function `settleMyFulfilledReferralReserve` accepts only an allocation ID. It authenticates through the first-primary D1 session and permits only the merchant who owns the fulfilled order. It does not accept caller-supplied amounts, currency, beneficiary IDs, route participants, ancestry, reward targets, or destination rows.

The writer derives all source facts through `loadVerifiedReferralSettlementAttribution`, builds the immutable attribution snapshot, and runs the deterministic settlement planner. It refuses non-v2 allocations, non-fulfilled orders, mismatched seller ownership, invalid reserve facts, and incomplete route/ancestry evidence.

## Deterministic settlement construction

- Stable IDs are SHA-256-derived from allocation and destination identities.
- The settlement idempotency key is `referral-settlement:v1:<allocationId>`; the audit row uses the exact same key.
- One aggregate tree reward is created per beneficiary user. Its legacy scalar child/depth projection is the first canonical path in the same ordering used by the path-contribution materializer; every path contribution is persisted beneath that aggregate.
- One aggregate transaction reward is created per distinct route merchant. Its target is the first outgoing receiver in the exact fulfilled order snapshot, or NULL for a terminal receiver. Every hop/source/receiver role is stored in the append-only route-participant ledger.
- Budget Surplus is grouped by the existing approved reason and component reclassifications remain separately attributable to the tree and transaction components.
- Every monetary destination is held. The reserve remains reserved; this writer does not authorize payout or release.

## Atomic batch order

1. Insert the settlement header in `preparing`.
2. Insert all component-specific reserve reclassifications.
3. Insert Budget Surplus destinations.
4. Insert aggregate tree and transaction rewards.
5. Insert tree path contributions and transaction route-role evidence.
6. Insert the actor audit event.
7. Commit the settlement header using the audit event's exact timestamp.

All writes run through one D1 `batch()`. Row arrays are encoded as bounded JSON payloads and expanded with SQLite `json_each` in a single insert statement per ledger, avoiding per-row binding growth. Row-level database guards still run for every inserted row. Oversized payloads fail closed before any write.

## Readback and retry

After a successful batch, the writer checks every statement's affected-row count and performs an exact first-primary readback. If the batch acknowledgement is ambiguous, it performs the same readback before returning. Readback compares the settlement header/snapshot, reclassification rows, aggregate rewards, tree path rows, route-role rows, Budget Surplus rows, actor audit event, reserve balance, and component conservation.

A same-key retry succeeds only if the complete committed state matches the deterministic expected state. A different or partial state fails closed. Atomic batch rollback is expected to leave no partial settlement facts.

## Verification and remaining gates

- SQLite-backed tests cover an unattributed full-reserve settlement, same-key retry, injected audit failure rollback, lost acknowledgement after commit, and actor ownership.
- The separate A→B→C SQLite integration test covers the verified resolver, snapshot, target projection, all source/receiver role rows, and append-only behavior.
- CircleCI `ci/circleci: verify` passed on the exact head above, including the full Bun test suite, local D1 migration smoke test, Cloudflare Worker build, server transport check, and HTTP RPC security tests.
- The HTTP RPC security harness now drives the actual built Worker against local Wrangler D1 and verifies injected audit-failure rollback, response-loss retry, concurrent same-allocation calls, unauthenticated/customer/cross-merchant denial, exact reserve conservation, and held-only state.
- A separate SQLite-backed writer suite also verifies same-key retry, simulated D1 batch acknowledgement loss, and atomic rollback. These are local CI tests, not a populated remote D1 rehearsal.
- Still required before Issue #58 closes: populated remote D1 migration rehearsal, production-grade concurrency/retry observation against the deployed D1 environment, and review/approval of the authenticated endpoint's invocation point. The local Worker/D1 rollback, concurrency, and response-loss retry gates now pass.
