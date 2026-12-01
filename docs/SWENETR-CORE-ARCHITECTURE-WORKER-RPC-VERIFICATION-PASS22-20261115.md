# SWENETR Core Architecture Branch — Worker/RPC Verification Gate (Pass 22)

Date: 2026-11-15  
Branch: `docs/core-architecture-boundary-map-20261114`

## Change

Added this architecture branch to the existing CircleCI Cloudflare Worker verification allow-list. The branch now executes the same conditional sequence already used by selected hosting and ledger branches:

1. `bun run build:cloudflare`
2. `bun run check:server-transport`
3. `bun run test:http-rpc-security`

The normal production build and the existing exact-head checks continue to run afterward.

## Why

The standard production build plus generated transport-ID and AI bundle-marker checks do not exercise the deployed Worker request path. The existing HTTP/RPC security harness builds a fault-test Worker, applies migrations to a disposable local D1 store, and sends real HTTP requests to the local Worker. Running it on the core architecture branch closes a branch-specific evidence gap without changing product runtime behavior.

## Safety boundary

- The harness is configured for a dedicated local-only D1 database and temporary persistence directory.
- The change does not add remote/preview database flags, alter production D1, or deploy a Worker.
- No business policy, financial ledger, runtime handler, AI capability, or command execution behavior changes.
- The HTTP/RPC harness currently has broad commerce/session/CSRF and D1 fault coverage; this gate does not yet constitute AI-specific HTTP/RPC authorization and tenant-isolation coverage.

## Verification

Exact-head CircleCI result must be recorded after this commit. Until the workflow finishes, Worker build and HTTP/RPC behavior remain pending for this branch.
