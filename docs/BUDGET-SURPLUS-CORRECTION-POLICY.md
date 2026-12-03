> **ACTIVE CORRECTION / LEDGER CONTRACT — SUBORDINATE TO CANONICAL POLICY (2026-11-27).** This document governs append-only correction and reversal mechanics. The business conditions that determine which current commission components belong in Budget Surplus are defined by [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). Do not infer entitlement policy from historical examples below.

# Budget Surplus Linked Correction Policy

**Owner-approved:** 2026-11-19  
**Status:** Schema, server API, and owner review UI implemented; runtime verification pending.

## 1. Accounting rule

An original Budget Surplus entry is never edited, deleted, or replaced. Migration 0260 blocks SQLite `INSERT OR REPLACE` against original cash and TAHAWY source rows. A correction is recorded as a new, append-only reversal entry linked to the exact original source entry. The original record, its amount, currency, allocation, component/bucket, reason, and timestamp remain intact.

Cash minor-unit entries and TAHAWY entries are separate source kinds. A correction cannot cross ledgers, currencies, allocations, or component identities.

## 2. Request and independent approval

1. An authenticated non-owner account submits a correction request with the source entry ID, a positive canonical integer correction amount, a reason, and a UUID idempotency key. The configured project owner cannot submit their own request.
2. The server loads the exact source row and snapshots its identity, allocation, component/bucket, currency, and original amount. The request amount cannot exceed the original source amount.
3. The request and its requested event are inserted atomically. This step does not change any balance.
4. The configured project owner independently reviews and approves the request with a reason, UUID idempotency key, and explicit confirmation phrase.
5. Approval, approved event, linked reversal entry, and reversed event are written in one D1 batch. If the result is ambiguous, the API reports success only after persisted read-back proves the exact approval, reversal and terminal event.

The requester and approver must be different identities. The owner-only server check is authoritative; UI visibility is not authorization.

## 3. Database invariants

- Source snapshot must match an existing immutable cash or TAHAWY surplus row exactly.
- Original source amount and correction amount must be canonical positive decimal integers (no sign, decimal point, or leading zero); the API and request UI accept up to 120 digits. TAHAWY surplus and Association reward writers also reject noncanonical source values and fail closed if malformed legacy values exist in the affected pool. The correction amount cannot exceed the exact source amount.
- Cumulative reversal entries for the same original source cannot exceed its exact original amount. The database sums decimal strings digit-by-digit; it does not use SQLite INTEGER/REAL aggregation, so TAHAWY precision is preserved.
- A reversal row must match the approved case's source kind, source ID, allocation, component, currency, and exact requested amount. The approval lifecycle event must already exist before reversal insertion.
- A reversed event requires the independent approval and its exact linked reversal row.
- Cases, approvals, reversal entries, and lifecycle events are append-only and cannot be updated, deleted, or replaced through SQLite `INSERT OR REPLACE`. Migration 0258 explicitly rejects conflicting inserts before SQLite replacement handling.
- Cash and TAHAWY source pools are capped independently. No exchange rate, conversion, wallet credit, payout, reserve release, or Budget Surplus transfer is performed.

## 4. Operational/API boundary

- requestMyBudgetSurplusCorrection: authenticated non-owner request intake; request only, no financial effect.
- approveOwnerBudgetSurplusCorrection: configured owner-only execution; atomic approval + reversal + terminal event.
- getOwnerBudgetSurplusLedger: owner-only read now includes correction cases and reversal rows for audit visibility.
- /developer: displays requests, approval controls, and immutable reversal history.

## 5. Verification gates

- Focused migration regression tests are authored for independent approval, exact source snapshots, cumulative partial reversal caps, arbitrary-precision TAHAWY values, and completion requirements.
- Run the focused Bun tests and complete ordered local D1 migration chain.
- Authenticated Worker/RPC regression coverage is now authored in `scripts/test-http-rpc-security.mjs` for non-owner request intake, configured-owner request denial, non-owner approval denial, idempotent replay/conflicting keys, requester-scoped status, source-row preservation, forced batch rollback/retry, and concurrent single-winner approvals. It remains unexecuted pending the pinned Bun/Worker/D1 runtime.
- Confirm the deployed owner UI displays original entries and reversals as separate rows; do not net values using JavaScript floating-point arithmetic.
- No production migration, live financial correction, transfer, payout, or deployment is authorized by this policy document.

## 6. Net accounting and reconciliation

Migration 0257 integrates approved reversals into the originating allocation-pool conservation guards; migration 0259 restricts that effect to cases with a persisted terminal `reversed` event.

- Cash minor-unit cap triggers read `budget_surplus_cash_net_by_allocation_bucket`, which subtracts only terminally completed, independently approved cash reversals from each immutable source row. Cash arithmetic remains within the pre-existing safe-integer ceiling.
- TAHAWY Association pool guards compare (rewards + original TAHAWY surplus) against (allocation pool + terminally completed, independently approved TAHAWY reversals), using digit-by-digit decimal-string addition. No SQLite INTEGER/REAL cast is used.
- The owner ledger exposes cash net totals from the SQL view and TAHAWY net totals calculated with JavaScript `BigInt`. The UI renders these exact strings separately from original entries and reversal history.
- A reversal therefore reduces the net surplus booking and returns only its approved amount to the originating allocation's unallocated capacity for future valid accounting allocation. This is not a release of an existing held reserve and does not create a wallet credit, payout, transfer, conversion, or new surplus entry.
- Any malformed or negative TAHAWY net result fails closed and prevents the net total from being displayed as valid.

## 7. Verification gates

Migration 0257 (net pool conservation), migration 0258 (correction evidence no-replace immutability), migration 0259 (terminal-completion-only netting), migration 0260 (original source no-replace immutability), migration 0261 (canonical TAHAWY pool amounts), and their focused regression cases are authored. The TAHAWY net-calculation suite now has five cases, including reversal-before-credit row ordering. Runtime verification remains pending: run the complete ordered local D1 migration chain, focused Bun tests, authenticated Worker/RPC tests, and true D1 concurrent approval tests. Do not claim these checks passed until their outputs are available.

## Verification source-audit update — 2026-11-20

All six correction migrations (0256–0261), the 17-case `tests/budget-surplus-linked-corrections.test.ts` fixture, and the five-case TAHAWY net helper suite have now been directly inspected. Two additional fixture cases ensure that a terminal `reversed` event attributed to an actor other than the independent approver cannot reduce either cash net surplus or TAHAWY Association pool usage. This is source-level review only; Bun, local D1, Worker/RPC and concurrency execution remain pending.

- Requester-facing and idempotency status must classify a correction as `reversed` only when the terminal event actor matches the independent approver recorded for that case. A mismatched terminal event must leave the request at `approved` and must not expose a reversal identifier.
