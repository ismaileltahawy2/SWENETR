# SWENETR — TanStack Route and Server-Function Transport Boundary Audit

**Date:** 2026-11-14  
**Snapshot basis:** branch-head source reads immediately after commit `8aa5b96b9e144cb6314baecf75f7c217d1a74f1c`  
**Status:** Static configuration audit; build output not inspected because no build was run.

## 1. Server-function transport proof already present

The repository defines `check:server-transport` in `package.json`, invoking `scripts/verify-server-function-transport.mjs`.

The script inspects generated `dist/server` and `dist/client` JavaScript and asserts:
- both generated bundles exist and contain JavaScript;
- the server output contains the `/_serverFn/` transport prefix and `x-tsr-serverFn` request marker;
- each of six selected functions has a derivable 64-character server-function ID in the server bundle;
- the same ID appears in the client bundle.

The six currently covered functions are `loginAccount`, `logoutAccount`, `placeOrder`, `registerAccount`, `updateOrderStatus`, and `recordMyTahawyAggregationChoice`.

This is valuable build-artifact evidence for those six functions only. It does not prove transport parity for all 38 commerce exports, nor does it exercise HTTP methods, validators, cookie propagation, request headers, serialized DTO privacy, error mapping, or authorization outcomes. The script was inspected, not executed.

## 2. Build and runtime boundary

- `package.json` defines `build` as UI check → `tsr generate` → TypeScript check → Vite build.
- `build:cloudflare` runs `SWENETR_CLOUDFLARE=1 vite build`; the fault-test build additionally selects the Worker fault-injection binding module.
- `vite.config.ts` configures TanStack Start with `server: { entry: "server" }`.
- In Cloudflare build mode, Vite targets the webworker runtime, bundles SSR dependencies, and leaves `cloudflare:*` runtime built-ins external.
- `src/server.ts` lazily imports `@tanstack/react-start/server-entry`, calls its `fetch(request, env, ctx)`, then applies response security headers and catastrophic SSR error normalization.
- `src/router.tsx` constructs the router from `src/routeTree.gen.ts`.

Any adapter extraction must therefore be validated against the generated Cloudflare server bundle and client references, not inferred from source imports alone.

## 3. Generated route-tree discrepancy requiring resolution

The checked-in `src/routeTree.gen.ts` snapshot lists 13 routes: `/`, `/about`, `/app`, `/contact`, `/dashboard`, `/login`, `/orders`, `/orders/$orderId`, `/policies`, `/robots.txt`, `/sitemap.xml`, `/suggestions`, and `/supplier`.

The same branch snapshot also contains route source modules declaring:
- `src/routes/developer.tsx` → `/developer`
- `src/routes/admin.approvals.tsx` → `/admin/approvals`
- `src/routes/admin.ai-tasks.index.tsx` → `/admin/ai-tasks/`
- `src/routes/admin.ai-tasks.$taskId.tsx` → `/admin/ai-tasks/$taskId`

Those four route paths do not appear in the checked-in generated route tree. This is a source/artifact discrepancy, not yet a confirmed runtime defect: `build` regenerates the route tree with `tsr generate`, and no regeneration/build was run during this audit. It must be resolved before treating the admin/developer routes as reachable transport consumers or using route files as proof of deployed UI call paths.

## 4. Required next proof work

1. Run the canonical `bun run build` in an environment with the repository's declared toolchain, then inspect the regenerated route tree and resolve whether the four route modules are included.
2. Run `bun run check:server-transport` after a successful build; record exact output and commit SHA.
3. Expand transport ID coverage from the current six functions to all 38 exports, or document a reasoned subset with explicit risk acceptance.
4. Add HTTP-level tests for method enforcement, validator failures, cookie/session propagation, trusted edge headers, response DTO privacy, error normalization, and authorization boundaries.
5. Verify both standard and Cloudflare-target builds where supported; verify the fault-injection transport path separately.
6. Update the caller inventory only after generated routes and built client/server references are available from the same exact build.

## 5. Extraction decision

No handler extraction is approved by this audit. `getPublicStats` remains a candidate only after:
- generated route membership and its client transport reference are verified;
- all import/re-export/wrapper callers are closed;
- its exact DTO and aggregate query contract are tested;
- its server-function ID is present in both exact-build server and client artifacts;
- security and error behavior remain equivalent.

**Non-claims:** No route generation, build, transport script, tests, deploy or runtime modification was performed. No financial or authorization policy changed.
