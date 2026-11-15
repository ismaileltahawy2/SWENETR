# SWENETR AI Agent Runtime — Working-Branch Source Inventory
**Date:** 2026-11-15  
**Branch inspected:** `fix/commission-reserve-terminal-states`  
**Classification:** Read-only repository inventory; findings are limited to the inspected branch tree and documents.

## Executive finding

The inspected working branch does **not currently provide repository evidence of a SWENETR-owned AI-agent orchestration runtime**. The branch contains AI-related instructions for vendored Higgsfield SDK packages, but those instructions govern how code consumes the SDKs; they are not SWENETR business-agent definitions, mission orchestration, authority policy, or runtime execution.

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
