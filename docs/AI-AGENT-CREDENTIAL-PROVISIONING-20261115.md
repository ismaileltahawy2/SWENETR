# SWENETR Agent Credential Provisioning — 2026-11-15

## Implemented provisioning primitive

Source: `src/lib/agents/provision-agent-workload-credential.server.ts`

The server-only primitive:
- requires an already active agent, a trusted owner principal supplied by its future server-side caller, explicit issuer/audience, and an idempotency key;
- creates a cryptographically random 256-bit secret per workload and a unique secret reference;
- issues an HS256 bearer token with a maximum lifetime of 300 seconds;
- provisions the secret through an injected `AgentWorkloadSecretStore` interface, never through request data or D1;
- inserts a new immutable workload identity and its audit event in one D1 batch;
- deletes the newly provisioned secret if the D1 batch fails; if cleanup itself fails, raises an explicit quarantine warning;
- allocates the next per-agent credential version without mutating prior workload identities.

The returned bearer token is a one-time output. Callers must deliver it through an approved secure channel and must never log it, persist it in D1, include it in audit details, or expose it to browser code.

## Tests added

`tests/agent-workload-credential-provisioning.test.ts` covers successful issue-and-verify, distinct identity/version rotation, inactive-agent rejection, secret cleanup after atomic batch failure, and short-lifetime enforcement. These tests use isolated SQLite and a fake in-memory secret store; they do not establish production secret-store integration.

## Not yet connected

- No owner-authenticated issuance endpoint or UI invokes this primitive.
- No production implementation of `AgentWorkloadSecretStore` is configured.
- No secret-store binding or owner identity binding has been verified in the hosting environment.
- No secure one-time credential delivery channel exists yet.
- No production D1 migration, deployment, or live workload authentication is performed.

Therefore this is a coded provisioning primitive, not an operational credential-management feature. The next integration must provide a platform secret store with least-privilege put/get/delete access, bind it server-side only, authenticate the owner from the existing session boundary, deliver the token once, and record issuance/revocation without exposing secret material.


## Revocation implementation update

Added `src/lib/agents/revoke-agent-workload-credential.server.ts`. It transitions an active or suspended workload identity to revoked, records an append-only audit event in the same D1 batch, then deletes its per-workload secret through an injected secret-store revoker. Repeated revocation is idempotently reported as already inactive. If secret deletion fails after D1 revocation, the function reports that the reference must be quarantined; the D1 revocation remains effective and the verifier rejects the identity before resolving a secret. Isolated tests cover successful revocation, secret deletion, post-revocation token rejection and repeat revocation. This remains a server-only primitive; no owner API/UI or production secret adapter is wired.
