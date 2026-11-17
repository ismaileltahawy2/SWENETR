# SWENETR Agent Workload Credential Security — 2026-11-15

## Scope and status

This document records the first server-side workload bearer verifier. It is an authentication boundary only; it does not issue credentials, create workload identities, grant capabilities, dispatch tasks, or authorize external effects.

Implementation:
- `src/lib/agents/authenticate-agent-workload.server.ts`
- `tests/agent-workload-credential-verification.test.ts`

## Credential contract

A workload credential is a short-lived JWT-shaped token signed with HMAC-SHA-256. Accepted tokens require:
- fixed algorithm and type: `HS256` / `JWT`;
- exact configured issuer and audience;
- `sub` matching the registered workload ID;
- `agent_id` matching the workload's registered agent;
- `credential_version` matching the current immutable workload identity version;
- `iat`, `nbf`, and `exp` with a maximum lifetime of 300 seconds and 30 seconds of clock skew;
- a bounded, non-empty `jti`.

The verifier re-reads D1 on every authentication and rejects missing, inactive, suspended, revoked, not-yet-valid, expired, or version-mismatched identities. The secret is resolved only by the credential reference read from the trusted D1 row. Secrets must be at least 32 bytes and must come from a platform secret manager; request data, source control, D1 rows, logs, and audit payloads are not secret stores.

## Rotation and revocation model

Workload identity credential facts are immutable in migration 0185. Rotation must create a new workload identity with a new workload ID and next credential version, provision a distinct secret reference, issue new exact-scope grants, validate the new credential, then revoke the old identity and its grants. Do not mutate the secret reference or version in place. Revocation and agent suspension/retirement must be checked at authentication and authorization time.

## Trust boundary

The function is server-only and returns a principal only after signature and registry checks. The caller must obtain the bearer header from a trusted server request boundary, never from a browser-supplied identity object. The resulting principal is then passed to the existing server-only capability authorizer, which independently rechecks current agent/workload state and exact grant scope.

The current implementation deliberately has no token issuance endpoint or credential-management UI. The environment has not yet supplied a configured secret resolver backed by platform secrets, and the owner binding is not evidenced as configured. Therefore this verifier is not wired into a live route and cannot authenticate a running agent yet.

## Test coverage

The isolated SQLite test suite covers valid verification, signature tampering, stale credential version, revoked identity (including no secret lookup), issuer/audience mismatch, excessive lifetime, and missing/weak secret material. These tests require an exact-head CI result before they may be marked tested. They do not prove Cloudflare Worker/D1 deployment behavior or production secret binding.

## Explicit non-goals

- No production migration or D1 write.
- No credential issuance or rotation action.
- No shared/global HMAC secret.
- No queue, lease, task execution, or effect gateway.
- No money, customer, order, or production data access.
- No deploy, merge, or public release.


## Durable cleanup quarantine follow-up — 2026-11-17

If a workload secret deletion fails after a partial write or after D1 revocation, the system now persists a non-secret quarantine record keyed by credential reference. It records workload ID, agent ID, credential version, failure reason and retry metadata; the record contains no bearer or secret bytes.

A server-side recovery primitive retries idempotent deletion and moves the record from pending to recovered only after the delete succeeds. Repeated revocation routes through this recovery primitive when a pending record exists. Quarantine audit writes are atomic with the quarantine state. No public retry route or automatic scheduler is enabled.

The repository-level migration, service and regression tests passed CircleCI on exact code/test commit `13e247f903cbfe3e1f578f76500293ccde761a98`. Production D1, root-key bindings, and live secret-store behavior remain unverified.
