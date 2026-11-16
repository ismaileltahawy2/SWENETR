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

Approved architecture decision. Implementation is staged behind the existing server-only secret-store interface. Production integration remains blocked on provider/account validation, key recovery design, exact runtime binding verification, and all verification gates above.