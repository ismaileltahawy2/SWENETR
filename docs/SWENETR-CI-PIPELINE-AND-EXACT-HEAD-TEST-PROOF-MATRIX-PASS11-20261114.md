# SWENETR CI Pipeline and Exact-Head Test Proof Matrix — Pass 11
Date: 2026-11-14

## 1. Scope and evidence boundary

This pass inspects the checked-in CircleCI pipeline and package scripts to identify which tests/builds are expected for the current documentation branch, which checks are conditional on a branch allow-list, and what an actual CI green result would prove.

Snapshot: branch `docs/core-architecture-boundary-map-20261114`, HEAD before this pass `1b305cb10118dec84f328a49d442b5e7b745e098`. Inspected `.circleci/config.yml` and `package.json`. This is pipeline configuration inspection only; no CI job was triggered and no test/build command was run.

## 2. CircleCI job order

The configured `build-and-test / verify` job runs these steps in order:

1. Checkout.
2. Install Bun.
3. `bun install --frozen-lockfile`.
4. `bun run check:ui`.
5. `bun run check:adapted`.
6. `bun run lint`.
7. `bun run typecheck` (which itself runs `tsr generate && tsc --noEmit`).
8. CircleCI Smarter Testing: `circleci testsuite run "ci tests"`.
9. Store test results.
10. Full test suite: `bun run test` (package script is `bun test tests/*.test.ts`); this follows Smarter Testing and is explicitly named “no selective test skipping”.
11. `bun run test:d1:local` (local emulator only).
12. Generate PDSE source-evidence inventory and verify source map.
13. Verify P0-A financial source-to-consumer lineage.
14. Generate and verify PDSE plan, dispatch readiness and synchronization ledger artifacts.
15. Conditional Cloudflare Worker build/transport/HTTP-RPC security checks.
16. `bun run build` production bundle.

The integration-style filename `tests/ai-task-read-lifecycle.integration.test.ts` ends in `.test.ts`, so it matches the package's `tests/*.test.ts` glob. It is source-included by the full test command; actual execution remains unverified until CI completes.

## 3. Conditional Cloudflare branch gate

The Cloudflare branch case list includes selected hosting, fulfillment, commission, stockout, referral and PDSE branches. The current documentation branch `docs/core-architecture-boundary-map-20261114` is not in that allow-list.

Therefore, on this branch the following configured commands are skipped:
- `bun run build:cloudflare`
- `bun run check:server-transport`
- `bun run test:http-rpc-security`

The final standard `bun run build` still runs after the conditional block. This distinction matters: a green CircleCI job on this docs branch would cover the standard build and configured test pipeline, but would not by itself prove Cloudflare Worker bundle, server-function transport parity or HTTP-RPC fault-test parity on this branch.

## 4. AI architecture proof mapping

| Required proof | Configured pipeline evidence | What it does not prove |
|---|---|---|
| UI contract | `check:ui` | Runtime visual/interaction acceptance |
| Adaptation constraints | `check:adapted` | Business behavior |
| Static quality | ESLint | Correctness of all domain invariants |
| Type/generated route checks | `typecheck` runs route generation + TypeScript | Production Worker transport unless conditional checks run |
| AI and domain unit/integration tests | Full `bun run test` | Production D1 migration state or deployed secrets/config |
| Local migration behavior | `test:d1:local` | Actual production D1 migration state and data |
| Worker build | Conditional `build:cloudflare` | Not executed on current docs branch by branch allow-list |
| Server function transport correspondence | Conditional `check:server-transport` | Not executed on current docs branch; current script has its own finite function coverage |
| HTTP-RPC fault behavior | Conditional `test:http-rpc-security` | Not executed on current docs branch |
| Standard production bundle | Final `build` | Deployment, runtime health or production migration parity |
| PDSE artifacts | Inventory, source-map, P0-A and plan verification steps | Agent execution correctness or business transaction correctness |

## 5. Exact-head evidence policy

For any later “tested” declaration, record:
- exact commit SHA tested;
- CircleCI workflow/job URL and terminal state;
- test command and summary counts;
- whether Smarter Testing and the full suite both completed;
- local D1 smoke result;
- standard build result;
- whether conditional Worker/transport/HTTP-RPC checks ran or were skipped;
- artifacts and failure logs for any relevant test.

A pending status is not a pass. A green status for an earlier SHA does not prove the current HEAD. A green documentation-branch run does not substitute for the branch-gated Worker/transport checks.

## 6. Current verification state at audit time

At the start of this pass, the last verified PR #76 head was `4c573cc6e94795820cf607dea3dda455db4292d3` and CircleCI `ci/circleci: verify` was pending. The PR was open, draft and unmerged. This status is historical to the pre-Pass-11 snapshot; re-check the latest head/status after this document commit.

No claim is made that any tests, build, local D1 migration smoke test, Cloudflare Worker build, transport check or HTTP-RPC security check passed.

## 7. Change and verification record

- CI configuration and package script inspection only.
- No CircleCI workflow was triggered or rerun.
- No test, typecheck, lint, migration smoke test or build command was executed.
- No runtime, workflow configuration, branch allow-list, migration or deployment changed.
