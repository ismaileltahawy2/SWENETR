# Agent Credential Control Plane — execution checkpoint (2026-11-15)

## Completed in this checkpoint

- Added a bounded workload-identity query to the owner-authenticated overview.
- Added an owner-console table showing workload ID, agent label, credential version, lifecycle state, not-before, expiry, and revocation timestamps.
- Kept credential references, bearer tokens, and secret material out of the response and UI.
- Added API/UI contract assertions for the metadata-only boundary.

## Evidence and status

- Branch: `fix/commission-reserve-terminal-states`.
- Relevant source: `src/lib/api/agent-control-plane.functions.ts`, `src/routes/agents.tsx`.
- Relevant test: `tests/agent-control-plane-api-contract.test.ts`.
- Earlier exact-head CI pass: `39964415073fc2707f1ace804ccfb36251d9faca`, which included provisioning and revocation but predates this visibility change.
- Credential allocator and provisioning hardening CI: `1d385613248f9c025ce3bffa86299dc0839a56c1` passed `ci/circleci: verify`.

## Remaining security gates

- Configure a supported platform secret store and bind its access server-side only.
- Implement owner-authenticated issuance/revocation routes with a one-time secure token delivery mechanism.
- [x] Added atomic per-agent credential-version allocation in migration 0223; concurrent issue requests reserve distinct versions.
- [x] Strengthened idempotency and partial-secret-write cleanup behavior; cleanup failure explicitly quarantines the reference.
- [x] Exact-head CircleCI `verify` passed for the allocator, provisioning hardening and cleanup-failure regression.
- Verify the Worker/D1 runtime and production secret-store binding in the actual hosting environment.
- Keep mission dispatch and external effects disabled until these gates and the capability-grant lifecycle are proven.

No production migration, deployment, merge, or external/financial action was performed.


## Follow-up execution — 2026-11-16

The missing concurrency-safe version allocator and partial-secret-write cleanup tests have now been implemented and passed CircleCI. Remaining gates are unchanged: select and configure a supported platform secret store, bind it server-side only, derive owner identity from the authenticated session, and design a one-time token delivery path that never exposes secrets to browser logs or persistent client storage. The current implementation remains a server-only primitive; issuance/revocation API and UI routes remain unimplemented and no live workload credential has been provisioned.
