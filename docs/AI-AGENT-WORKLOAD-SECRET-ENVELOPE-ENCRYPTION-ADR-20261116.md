# Agent Workload Secret Storage — Architecture Decision (2026-11-16)

## Decision

Approved: use application-level envelope encryption for per-workload agent credentials. Persist only authenticated ciphertext and non-secret metadata in D1. Keep the root encryption key outside D1, source control, request/response bodies, browser code, and logs.

Cloudflare Secrets Store is a candidate root-key delivery mechanism, not a mandatory production dependency. Its current open-beta status, one-store/100-secret account limits, static Worker binding model, account eligibility, and pricing/availability must be revalidated before binding or production use. The cryptographic storage contract is provider-neutral so a supported Worker secret binding or another approved KMS/secret manager can supply the root key.

## Cryptographic contract

- Algorithm: AES-256-GCM using Web Crypto.
- Generate a fresh 256-bit data-encryption key (DEK) per workload credential secret; generate a fresh 96-bit nonce for every encryption operation.
- Encrypt the credential secret with AES-GCM and authenticate canonical additional authenticated data (AAD) containing the immutable credential reference, workload identity, agent identity, credential version, and schema/domain discriminator.
- Wrap each DEK with a root key held outside D1. The root key is versioned and selected by a non-secret key identifier. The wrapped DEK, nonce, ciphertext, authentication tag (as emitted by Web Crypto), algorithm/schema version, root-key ID, and non-secret binding metadata may be persisted in D1.
- Never reuse a nonce with the same key. Never persist plaintext credential secrets or plaintext DEKs. Never log key material, bearer tokens, plaintext secrets, or decrypted DEKs.
- Reject unknown algorithms/schema versions, missing key IDs, malformed encodings, invalid AAD bindings, authentication failures, and revoked/expired identities. Fail closed; do not fall back to plaintext or a weaker cipher.
- Keep credential reference and version immutable for a stored envelope. A mismatch must fail authentication.

## Key lifecycle and recovery

- Maintain an inventory of active and retiring root-key IDs without recording key values.
- Rotation is staged: provision a new root key externally; deploy a Worker version that can read both old and new key IDs; re-wrap DEKs (or re-encrypt envelopes) in bounded batches; verify counts and authentication; only then retire the old key.
- Never delete the old root key until all envelopes referencing it have been migrated and recovery evidence is recorded.
- Back up root keys using the provider's supported secure recovery/export process, or document explicitly that loss is unrecoverable and block production use until an independently tested recovery path exists. Do not store backup key material in D1 or the repository.
- Root-key compromise requires emergency rotation, credential revocation/rotation as appropriate, audit, and quarantine of affected references.

## Runtime and storage boundary

- The existing AgentWorkloadSecretStore abstraction remains the only interface used by provisioning, verification, and revocation services.
- Implement a D1 ciphertext repository plus an envelope-encryption adapter behind that interface; inject the root key only from a server-side secret binding at runtime.
- The adapter must implement idempotent put/delete semantics and exact reference/version binding. Reads must authenticate/decrypt only after the workload identity and lifecycle checks have passed.
- No browser route, public API, client bundle, telemetry, exception text, or audit payload may receive plaintext secrets, DEKs, root keys, or ciphertext unless explicitly required by the server-only storage adapter.
- Preserve existing provisioning safeguards: atomic per-agent version allocation, idempotency preflight, cleanup after partial writes, reference-bearing quarantine errors, revocation-first authorization denial, and retryable idempotent deletion.

## Verification gates

1. Unit tests for AES-GCM round-trip, tamper detection, wrong AAD, wrong credential reference/version, wrong key ID, malformed envelope, and nonce freshness.
2. Contract tests for idempotent put/delete, partial-write cleanup, concurrent writes, key rotation across old/new key IDs, and unavailable/missing root-key fail-closed behavior.
3. D1 migration tests for ciphertext-only schema constraints and immutable reference/version/key metadata.
4. Runtime integration test using a non-production secret binding and the actual Worker/D1 adapter.
5. Security review confirming that no plaintext secret or DEK enters D1, logs, audit events, browser responses, or source control.
6. Exact-head CircleCI verify success before considering the adapter complete.

## Explicit non-goals

- No Cloudflare account secret, store, API token, binding, production D1 migration, production deployment, or live credential issuance is created by this decision.
- No owner issuance/revocation route or one-time delivery channel is authorized by this ADR.
- No plaintext fallback, hard-coded key, committed local secret, or per-workload static Secrets Store binding is permitted.

## Status

Approved architecture decision; the following implementation slice is complete behind the existing server-only secret-store interface:

- [x] D1 ciphertext schema and immutable envelope metadata (migration 0224).
- [x] AES-256-GCM envelope adapter with a fresh DEK per credential, unique nonces, purpose-specific AAD, exact workload/agent/version checks, ciphertext-only D1 persistence and idempotent deletion.
- [x] Round-trip, ciphertext-at-rest, wrong identity, malformed key, tamper-authentication, immutability and staged old-key read tests.
- [x] Bounded root-key DEK rewrap with per-row conditional replacement and a regression proving concurrent deletion cannot be undone.
- [x] Exact-head CircleCI verify passed for adapter hardening commit `19800d58a4ea2869e9a949c119559fdf7a43bafc` and race-test commits `49b87227c46d94bf926a528fdfc244641618b419` and `19eb4890253d6530a6834c2fb8053f1524771a0e`.

Production integration remains blocked on provider/account validation, independently tested key recovery, actual Worker/D1 runtime binding verification, owner-authenticated issuance/revocation routes, secure one-time token delivery, and production migration/deployment. Cloudflare Secrets Store remains a candidate only; no account resource, binding, production secret or deployment has been created.

## Durable cleanup quarantine follow-up — 2026-11-17

- [x] Workload secret cleanup failure now has a durable reference-only quarantine record, parallel to the verifier cleanup model (migration 0240).
- [x] Provisioning rollback and revocation cleanup record the exact workload/agent/credential-version identity, reason, timestamps, and retry metadata; no bearer, secret bytes, DEK, or root key is stored.
- [x] Quarantine identity is immutable, retry metadata cannot regress, history cannot be deleted, and recovery is one-way.
- [x] Explicit server-side retry deletes the referenced secret idempotently and records recovery only after deletion succeeds; retry failure increments metadata and retains pending state.
- [x] Atomic audit rollback, partial-write cleanup failure, revocation cleanup failure, retry failure, recovery replay and immutable-state tests passed CircleCI on `13e247f903cbfe3e1f578f76500293ccde761a98` (code/tests) and `da7f7cd7ca25ab22a7aea5cb6e821c04b8d5bebb` (documentation).
- [ ] Retry is not scheduled or exposed as a public route. Hosted D1, production secret bindings, and production migration/deployment remain unverified and unauthorized.


## Rewrap batch atomicity and retirement inspection — 2026-11-17

- [x] Regression covers a later-row replacement failure after an earlier row has already been processed in the same rewrap batch. Both workload and verifier batches must roll back all earlier row replacements and preserve old-key envelopes.
- [x] Retirement inspection remains blocked while either envelope family references the retiring key, and now explicitly fails closed when either family query fails.
- [x] Exact code/test head `6b7679156fd0c3ef0229c995bafaecffb082945a` passed CircleCI verify.
- [ ] This is repository/SQLite adapter evidence only; hosted D1, external key backup/recovery, and production key retirement have not been exercised.


### Retirement precondition clarification — 2026-11-17

A zero-reference result from both D1 envelope tables is necessary but not sufficient to destroy a retiring root key. Before final retirement, operations must prove that every old Worker writer is drained and all live writers use a non-retiring active key, then repeat the cross-family reference count. The inspection function is read-only and reports database state only; it does not certify Worker-fleet convergence or authorize key destruction.
