# SWENETR AI Agent Runtime — Working-Branch Source Inventory
**Date:** 2026-11-15  
**Branch inspected:** `fix/commission-reserve-terminal-states`  
**Classification:** Read-only repository inventory; findings are limited to the inspected branch tree and documents.

## Executive finding

The initial read-only inventory captured a pre-runtime baseline: at that inspection point, the branch did not yet contain a SWENETR-owned AI-agent orchestration runtime. Subsequent implementation commits on the same working branch have since added the registry, capability authorization, mission/task runtime, approval controls and tenant-scoped human review described in the implementation blueprint. The original inventory findings below remain historical evidence about the initial baseline, not the current branch state.

This is a source-readiness blocker for implementing the proposed unified SWENETR agent platform in-place. Do not confuse the platform architecture document with an implemented runtime.

## Evidence inventory

| Area | Inspected evidence | Finding |
|---|---|---|
| Root project status | `README.md` on the inspected branch | Explicitly says full application source migration is incomplete and repository is not deployable until source/configuration/platform bindings are migrated and tested. |
| Root agent instructions | `AGENTS.md` | Explicitly identifies itself as inherited scroll-scrub/Higgsfield website-template material and says it is not authoritative SWENETR product/architecture/security/financial guidance. |
| Main source tree | Recursive tree of root `src` (274 entries; not truncated) | No source paths named or structured as SWENETR AI agents, mission/task orchestration, agent dispatch, or agent runtime were found in this path inventory. |
| Database migrations | Recursive `migrations` tree (172 entries; not truncated) | Latest listed migration is `0184_tahawy_aggregation_compensation_return_ledger.sql`. No migration filenames for AI agents, missions, task runs, dispatch, execution leases, or effect intents were present. |
| Tests | Recursive `tests` tree (132 entries; not truncated) | No test filenames for SWENETR AI-agent runtime, mission orchestration, dispatch, execution leases, or effect intents were found. |
| Vendored SDK packages | `packages/fnf`, `packages/fnf-react`, `packages/quanta` | Each contains an `ai/AGENTS.md` guide. The guides explicitly concern AI agents consuming the Higgsfield FNF/FNF-React/Quanta packages, their SDK APIs, model/generation jobs, cache integration and design-system usage. They are not SWENETR business-agent runtime code. |
| Package AI directories | Recursive trees for each package's `ai` directory | Each directory contains only its `AGENTS.md` guide in the inspected tree; no SWENETR agent runtime implementation is exposed there. |
| Master project plan | `docs/SWENETR-MASTER-PLAN.md` | Repeats that source migration is incomplete and release readiness is blocked/not accepted. |

## Interpretation and boundaries

1. The proposed `docs/AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md` is a target architecture specification only.
2. The FNF SDK's LLM client and generation-job lifecycle must not be represented as SWENETR's Executive Orchestrator or commerce/finance agents.
3. No new agent tables, permissions, APIs, workers, or specialist agents should be invented against an unverified scaffold. First identify and reconcile the authoritative SWENETR application source and platform bindings.
4. Do not copy the vendored Higgsfield package's agent instructions into SWENETR business-agent policy. Preserve the packages as third-party/vendor integration material.
5. The historical migration 0225 introduced by commit `f0584ed61528e5e01cfbd81deee8105fde1258f5` was reverted by `fcdb29615cff7aefd07c7313db5720c3cac66463` and is absent from this working-branch inventory. It is not implementation evidence.

## Ordered next actions

**A0.1 — Source provenance:** identify the authoritative SWENETR application source, its exact repository/ref, ownership and migration boundary. Reconcile it with the current repository's scaffold and package vendoring rules.

**A0.2 — Source/configuration/platform-binding inventory:** after the authoritative source is available, inventory app entrypoints, Worker/server functions, D1 bindings, migrations, authentication, authorization, secrets references (names only), UI routes and tests. Do not expose secret values.

**A0.3 — Runtime baseline:** only after A0.1–A0.2, map any existing task/agent/LLM orchestration implementation and compare it with the unified architecture. Reuse compatible components; do not create a second orchestrator.

**A0.4 — Acceptance baseline:** establish reproducible local tests and exact-commit CI for the migrated source before adding new agent runtime code.

**Status:** A0 source-readiness audit completed for the inspected branch tree; authoritative application source migration and runtime inventory remain blocked/incomplete. No runtime code, migration, database, financial state, deployment, or public release was changed.


## Additional source/configuration inspection

The inventory also inspected the root application manifest, package scripts, route entrypoints and server binding helpers:

- Root `package.json` identifies a TanStack Start / React / TypeScript application with Bun scripts, a Cloudflare Vite/Workers toolchain, D1 local test scripts, server transport checks, and Worker RPC security tests.
- `app.manifest.json` opts into D1 (`db: true`); it does not declare R2, KV or a Durable Object.
- `wrangler.jsonc` explicitly describes itself as build/dev configuration with placeholder app identity and placeholder resource IDs; deploy CI is expected to generate authoritative configuration from trusted platform metadata. It states that secrets are not stored in the file.
- `src/lib/api/commerce.functions.ts` is the current commerce server-function module. The root source tree contains a substantial `src/lib/commerce/` domain layer for orders, stockout routing, commissions, referrals, FX display and TAHAWY. This is existing commerce-domain code and must be preserved/reused; the finding is specifically that no SWENETR agent-orchestration runtime was found in the inspected source tree.
- `src/routes/index.tsx` consumes commerce server functions for product listing, public metrics, merchant listing and stockout route options. `src/routes/app.tsx` explicitly redirects the generic template `/app` route to `/dashboard` and comments that it is not the SWENETR commerce OS.
- `src/lib/bindings.server.ts` exposes optional Worker bindings and named SWENETR owner/admin/V3 flags; these are configuration contracts, not proof of a central agent capability registry or agent workload identity.

**Refined interpretation:** this is not an empty repository. It contains meaningful SWENETR commerce-domain code and D1-oriented tests/migrations, while the full source migration remains explicitly incomplete and the dedicated SWENETR agent runtime is not evidenced in the inspected branch. Agent implementation must be integrated with the existing commerce server-function/domain boundaries, not replace them or create duplicate business logic.


## Existing commerce server boundary map (read-only inspection)

The principal commerce API is `src/lib/api/commerce.functions.ts` (4,514 lines in the inspected version). It uses TanStack `createServerFn`, Zod input validation, a server-side `currentUser()` session lookup and `requireDb()` for the optional D1 binding. The file contains these existing boundaries:

| Existing function family | Observed entrypoints | Integration rule for future agents |
|---|---|---|
| Public discovery/read | `listProducts`, `listPublicStockoutRouteOptions`, `listPublicMerchants`, `getPublicStats` | Expose only approved public fields; do not leak merchant/customer private data. |
| Account/session | `registerAccount`, `loginAccount`, `logoutAccount`, `getAccount` | Never let an agent create, authenticate or impersonate a user. Use authenticated principal context supplied by the server. |
| Merchant operations | `createProduct`, `restockMerchantProduct`, `deleteMerchantProduct`, `getMerchantDashboard`, `updateOrderStatus` | Preserve existing merchant-role and row-owner checks. No cross-merchant access. |
| Customer/order | `placeOrder` | Treat as a material commercial action. Agent may prepare/compare; order placement requires the user's explicit action and existing idempotency/stock/price/commission safeguards. |
| Owner financial/policy | `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException`, owner referral settlement/preview functions, owner commission restatement preview functions | Preserve configured owner identity checks and explicit confirmation phrases. No agent self-approval or autonomous financial policy update. |
| TAHAWY | `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice`, `requestMyTahawyAggregationCompensation`, `approveOwnerTahawyAggregationCompensation` | Keep beneficiary and owner actions separate; preserve exact source, approval, idempotency and compensation boundaries. |
| Horizontal stockout route | `createStockoutReferral`, `startStockoutRouteJourney`, `appendStockoutRouteJourneyHop`, `listStockoutReferralCandidates`, `listMyStockoutReferrals` | Agent may recommend/prepare a route, but merchant identity, three-sale eligibility, canonical product identity, route cap, notifications and journey evidence remain server/database-enforced. |

**Important implementation caution:** these exported functions are application server-function entrypoints, not a ready-made internal agent adapter API. Do not invoke them from an agent by fabricating client/session context or by passing caller-selected handlers. Before enabling agent execution, define a server-only internal service/command layer that reuses the existing validated domain logic and receives a server-derived principal/capability context. Keep user-initiated checkout and owner-reserved actions outside autonomous agent authority.

The file's owner ledger reader checks `currentUser()` against `SWENETR_OWNER_USER_ID` through `canReadBudgetSurplus`; merchant operations check authenticated role and ownership. These are useful existing security patterns, not a substitute for a complete central agent capability registry.


## Branch divergence check — working branch versus main

A separate read-only tree comparison was performed to avoid assuming the default branch is the advanced implementation:

| Tree | `main` | `fix/commission-reserve-terminal-states` | Interpretation |
|---|---:|---:|---|
| Root `src` entries | 194 | 274 | Working branch contains a larger source tree. |
| `migrations` entries | 4 (0001–0004) | 172 (through 0184) | Working branch contains the advanced commerce schema history; main is substantially behind. |
| `tests` entries | 6 | 132 | Working branch contains substantially more regression coverage. |

The default branch also contains explicit revert commits for changes that were not intended to remain there. This confirms that `main` must not be treated as interchangeable with the active working branch. Continue source inspection and development on `fix/commission-reserve-terminal-states`; do not cherry-pick, mirror, merge or reset between branches without an explicit owner decision and a deliberate divergence review.

This comparison does not change the earlier finding: the working branch has substantial SWENETR commerce code but no evidenced SWENETR-owned AI-agent runtime in its inspected source/migration/test trees.


## Post-audit implementation delta — 2026-11-15

The initial inventory above is a dated baseline and has been superseded by committed implementation work on `fix/commission-reserve-terminal-states`. The current branch now contains:

- Agent identity, capability, workload, grant, policy-decision and audit schema/services (migrations 0185 onward).
- Persistent missions, task DAGs, dispatches, leases, result vault, scheduler, progress/result readers, review terminal resolution and effect-intent gateway (migrations 0186–0194 and server modules under `src/lib/agents/`).
- Owner approval decisions and revocation, immutable approval evidence, tenant-scoped human reviewer grants, human approval decisions, reviewer-grant revocation, and per-effect invalidation events (migrations 0195–0198).
- Server functions in `src/lib/api/agent-control-plane.functions.ts` for owner grant management, owner/human approval decisions, tenant-scoped approval queue metadata and integrity-checked proposal detail.
- SQLite regression coverage in `tests/agent-persistent-task-runtime-schema.test.ts`.

CircleCI passed for exact code-and-test commit `74a8729464c6534aea89e176e4c3c79667eebbdb` and exact API queue/detail commit `5ba494af9576944dabc7dfe1900a030773155b58`. This is repository/CI evidence only: local Bun and live D1 behavior remain unverified. Migrations 0185–0198 have not been applied to production; no reviewer grants were issued in production; no queue/Worker trigger, browser approval UI, external adapter execution, postcondition verification, or outcome-unknown reconciliation is enabled. Existing commerce APIs and ledgers remain separate and are not directly callable by the agent runtime.


The current branch also contains two generated file routes: `src/routes/agent-approvals.tsx` for tenant-scoped human review and reviewer decisions, and the updated `src/routes/agents.tsx` owner control plane for reviewer grant issuance, inventory and revocation. TanStack route generation and CircleCI passed on exact route/UI commits `6292881c673d9a754292824357fe05e94b0ee25e` and `06721d95cc8a88f54d1c5f246294e03809029ecb`. These are committed source/UI artifacts, not evidence of production deployment or live D1 migration.


A further server-only module, `src/lib/agents/read-authorized-agent-effect.server.ts`, now exposes an approved proposal to its exact verified workload only when the current lease ID, generation and token hash match. It rechecks live task/lease/dispatch/workload/agent/grant/capability/policy/approval state and the active reviewer grant for human approvals. Payload and effect descriptor hashes are verified before returning data. Regression tests and CircleCI passed for `f2da599a628ce212f71f2ab34cb13d0e90cf7e69`. No Worker/queue route or external adapter is connected.


Reviewer inbox delivery is implemented through `migrations/0199_agent_reviewer_inbox_notifications.sql`, the `agent_review_notifications` table, scoped insert/update/delete triggers, inbox list/read APIs in `src/lib/api/agent-control-plane.functions.ts`, and the inbox UI in `src/routes/agent-approvals.tsx`. Human approval preparation and reviewer-grant issuance both create scoped notifications. Migration/API/UI/test commit `e0a4ffa194b5cd65d1fdac745cf2d90174395c15` passed CircleCI. No email, push or background delivery worker is connected.


Migration 0199 additionally bounds notification creation and read timestamps at the database layer; read acknowledgement cannot be reset, backdated before creation, or future-dated. The exact migration/test commit `23f8ab472380815199b9e010c6819a6e07e229e8` passed CircleCI.


The effect execution boundary now includes `migrations/0200_agent_effect_execution_attempts.sql`, `src/lib/agents/begin-agent-effect-execution.server.ts`, and `src/lib/agents/recover-agent-effect-execution.server.ts`. The begin service atomically records a single lease-token-fenced attempt and moves the effect to `executing`; the recovery service only marks invalidated attempts `outcome_unknown`, with immutable evidence and no automatic retry. Regression tests passed CircleCI on `e788a09337d0ac8006b35fa48d8ef70ee608e43b`. Neither service is connected to an external adapter or Worker/queue trigger; the recovery authority has no production provisioning path.


The execution-start replay path now checks the authenticated workload's agent identity, exact lease token hash and current effect digest before returning an existing attempt. The recovery service rechecks all live validity windows and statuses, including dispatch, workload, grant, capability, policy and reviewer authority. Both follow-up commits passed CircleCI: `e96086611f542a85b4ba3b8c93a554cdb17af0a4`, `6e57466e526597bb5747b1da42f1d2564333f5c8`.


The recovery service no longer accepts a caller-supplied clock; all expiry checks and terminal evidence timestamps use server time. Commit `5499bd9d821740e18391054bcd154d64855c9eb2` passed CircleCI.
