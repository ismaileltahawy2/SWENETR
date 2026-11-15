# SWENETR AI Worker RPC Role-Boundary Contract — Pass 23

Date: 2026-11-15

## Change

Extended `scripts/test-http-rpc-security.mjs` with real HTTP requests against the locally built Cloudflare Worker for the AI endpoints. The test derives each server-function ID from the exact Worker build and covers:

- Unauthenticated task-history denial.
- Authenticated human task-history projection.
- Merchant denial from supplier-only preparation.
- Merchant denial from the customer-only order-timeline capability.
- Non-admin denial from the AI human-approval queue.
- Non-admin denial from approval recording.
- Before/after counts across all seven AI control-plane tables to ensure rejected/prepare-only requests do not write AI task, event, result, approval, consumption, manifest or execution-plan records.
- A successful merchant-owned timeline read creates one read task, four lifecycle events and one result; the task appears in the owning merchant's history and is absent from another merchant's history.
- Order count, stock quantity and commission-allocation count are checked before/after the read to verify that the AI read adapter does not mutate commerce state.

The checks use the existing disposable local D1 fixture and test sessions. They do not contact remote/preview/production D1.

## Proof boundary

This is real Worker transport coverage for the listed negative paths and one populated cross-tenant task-history case. It does not prove result/event endpoint isolation for populated rows, successful supplier preparation, configured-admin approval lifecycle, approval replay, or any executable business command. Those remain separate test cases.

## Safety

No production handler, schema, migration, financial policy, ledger, capability registry or execution flag changed. No remote database, deployment or agent command execution was enabled.

## Verification

The branch's CircleCI gate now includes the Worker build, generated transport-ID check and HTTP/RPC security harness. Exact-head CI must pass before these tests are marked verified.
