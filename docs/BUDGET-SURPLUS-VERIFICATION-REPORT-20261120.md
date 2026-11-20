# Budget Surplus Correction — Verification Report

Date: 2026-11-20  
Branch: `fix/commission-reserve-terminal-states`  
Scope: correction workflow, net-pool conservation, TAHAWY exact arithmetic, and isolated Worker/D1 verification.

## Executive result

**NOT COMPLETE — runtime verification is blocked.** Source review found and fixed one deterministic correctness issue in TAHAWY net aggregation. Authenticated Worker/RPC regression coverage has been added to the isolated test harness. The relevant CircleCI check for the new RPC test commit was observed as `pending`; no CI pass is claimed.

No production D1 database was accessed or changed. No production correction, payout, transfer, reserve release, merge, or deployment occurred.

## Six verification gates

| # | Gate | Result | Evidence / remaining work |
|---|---|---|---|
| 1 | Inspect migrations 0256–0261 and trigger lineage | **PARTIAL** | Directly inspected 0256, 0257, 0258 and 0260. 0259 and 0261 were only checked indirectly through the local D1 harness's expected trigger/view SQL assertions; their complete source files still require direct review. |
| 2 | Inspect the 13 migration regressions and 5 TAHAWY net cases | **PARTIAL** | The TAHAWY helper suite has five authored cases after adding row-order coverage. The 13-case migration fixture was not located for direct review in this pass. |
| 3 | Run focused Bun tests and full Bun suite | **BLOCKED** | This execution environment has Node.js 22 but no Bun binary and no checked-out repository. Neither `bun test` nor `bun run test` was executed. |
| 4 | Run the complete ordered local D1 migration chain | **BLOCKED** | The checked-in harness is pinned to `wrangler.d1-test.jsonc`, the `swenetr-d1-test-only` database, a zero placeholder database ID, and `--local` only. Wrangler is unavailable here; the chain was not run. |
| 5 | Add and execute authenticated Worker/RPC tests | **AUTHORED / NOT EXECUTED** | `scripts/test-http-rpc-security.mjs` now covers correction request intake, configured-owner request denial, non-owner approval denial, request replay/conflict, requester-scoped status, source-row preservation, concurrent approvals, and forced batch rollback/retry. |
| 6 | Test true D1 concurrent approval and rollback | **AUTHORED / NOT EXECUTED** | The Worker harness sends concurrent owner approvals and asserts exactly one winner; a test-only trigger forces reversal insertion failure and verifies approval/reversal/terminal-event rollback before retry. Real D1 execution remains pending. |

## Source findings and changes

### TAHAWY net calculation

File: `src/lib/commerce/budget-surplus-net.ts`

The previous implementation checked for a negative running total after each row. A valid ledger could therefore be rejected when a reversal row appeared before its corresponding credit row, even if the final net was positive. SQL row order is not guaranteed without an explicit `ORDER BY`.

The helper now:
- validates every amount as canonical positive decimal text;
- aggregates credits and reversals with `BigInt`;
- checks for a negative result only after aggregation;
- preserves allocation/component/currency isolation and deterministic output sorting.

File: `tests/budget-surplus-net.test.ts`

Added a fifth case proving reversal-before-credit ordering produces the same correct final net.

A local Node.js 22 check executed four isolated assertions against a copy of the updated helper logic: 39-digit precision, reversed row ordering, rejection of noncanonical text, and rejection of a negative final net. All four passed. This is not a Bun run and does not validate the repository test harness.

### Migration source review

- 0256: immutable source snapshot, canonical positive decimal text, independent approval, lifecycle actor checks, exact cumulative reversal cap, and append-only guards.
- 0257: cash net view and cash allocation-pool cap wiring; TAHAWY Association pool conservation uses recursive digit-by-digit arithmetic rather than SQLite numeric casts. Its initial reversal netting is intentionally superseded by the later terminal-event gate.
- 0258: explicit `BEFORE INSERT` no-replace guards for correction cases, approvals, reversal entries and lifecycle events.
- 0260: explicit no-replace guards for original cash and TAHAWY source rows.
- 0259 and 0261: D1 harness source assertions require terminal `reversed` event attribution in netting and canonical TAHAWY amount guards, but the migration files themselves remain to be directly inspected.

### Worker/RPC test coverage added

File: `scripts/test-http-rpc-security.mjs`

The new isolated Worker tests use the test owner binding and seeded merchant sessions. They assert:
- configured owner cannot submit a correction request;
- authenticated non-owner can submit and replay the same request;
- changed request payload cannot reuse an idempotency key;
- non-owner cannot approve;
- concurrent owner approvals converge to one persisted approval/reversal/terminal event;
- original cash source amount remains unchanged;
- forced reversal insert failure leaves no partial approval, reversal or terminal event;
- after removing the test-only failure trigger, the same approval key can be retried;
- request status is visible only to the authenticated requester.

These are authored tests, not observed runtime results.

## CI and execution environment

- CircleCI `ci/circleci: verify` for RPC test commit `a09b8eb1ea679257e526318994d2786d0849a167`: **pending** at last inspection.
- The subsequent documentation commit did not expose a status check in the GitHub status response.
- Available local binaries: Node.js 22.16.0. Bun, Wrangler and SQLite CLI are absent.
- No repository checkout is available in the execution container, so the repository's Bun scripts cannot be invoked from this session.

## Required closeout sequence

1. Directly retrieve and review migration 0259 and 0261, then verify the complete 0256–0261 trigger replacement/creation order.
2. Locate and inspect the 13-case migration regression fixture and all five TAHAWY net tests.
3. Run focused Bun tests, then the full `bun run test`.
4. Run `bun run test:d1:local` against the test-only local D1 configuration; require exact migration-ledger parity and a clean foreign-key check.
5. Run `bun run build:cloudflare` and `bun run test:http-rpc-security`; inspect the exact-head CircleCI job and logs.
6. Confirm concurrent approval single-winner behavior, atomic rollback, and idempotent retry in the disposable D1 database. Only then close the verification gate.

**Release boundary:** keep correction execution and all financial release paths fail-closed until all six gates have actual runtime evidence.
