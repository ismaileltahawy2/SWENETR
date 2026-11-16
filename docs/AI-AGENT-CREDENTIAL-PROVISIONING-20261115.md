# SWENETR Agent Credential Provisioning — 2026-11-15

## Implemented provisioning primitive

Source: `src/lib/agents/provision-agent-workload-credential.server.ts`

The server-only primitive:
- requires an already active agent, a trusted owner principal supplied by its future server-side caller, explicit issuer/audience, and an idempotency key;
- creates a cryptographically random 256-bit secret per workload and a unique secret reference;
- issues an HS256 bearer token with a maximum lifetime of 300 seconds;
- provisions the secret through an injected `AgentWorkloadSecretStore` interface, never through request data or D1;
- inserts a new immutable workload identity and its audit event in one D1 batch;
- rejects a previously used audit idempotency key before allocating a version or writing a secret; a one-time bearer token is never reissued on replay;
- deletes the newly provisioned secret if the D1 batch fails; if cleanup itself fails, raises an explicit quarantine warning containing the non-secret reference for quarantine;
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


## Concurrency and partial-write hardening — 2026-11-16

Migration `0223_agent_workload_credential_version_allocator.sql` adds an append-only, per-agent monotonic version counter. The provisioning service now reserves a unique version through one atomic SQLite/D1 `INSERT … ON CONFLICT … RETURNING` operation rather than reading `MAX(credential_version)` and incrementing in application memory. Concurrent provisioning requests therefore receive distinct versions; failed provisioning may consume a version, which is an intentional safe gap rather than reusing an identity version.

Secret cleanup now begins whenever a store write is attempted, not only after `put` resolves. The `AgentWorkloadSecretStore.delete` contract is explicitly idempotent for absent references. This covers a provider that commits the secret but loses its acknowledgement. If cleanup cannot be confirmed, the service fails with an explicit quarantine warning and does not create a D1 workload identity.

Regression tests cover:
- two concurrent provisioning requests receiving versions 1 and 2;
- partial secret write followed by successful cleanup;
- partial secret write followed by cleanup failure and explicit quarantine warning;
- D1 batch failure cleanup, token verification, rotation, revocation, idempotency replay rejection without version consumption, partial-write cleanup and explicit reference-bearing quarantine warnings on cleanup failure.

CircleCI `ci/circleci: verify` passed for allocator migration `b2846806a3e077c803576d5071d533bc0e372d93`, service hardening `8df1c52faf47966142c92e51f576a132b4de7a73`, concurrency/partial-write tests `671b28fef587888cdb34aa5d58fe1d861be5a1d8`, and cleanup-failure regression `1d385613248f9c025ce3bffa86299dc0839a56c1`.

These changes improve the server-only primitive but do not configure a production secret store, add issuance/revocation routes, or create a secure one-time delivery channel. No production D1 migration or deployment has occurred.

## Platform secret-store compatibility research — 2026-11-16

The official Cloudflare documentation currently describes Secrets Store as an open-beta account-level secret service with a 100-secret account limit. A Worker consumes a secret through a statically configured binding that names the store and secret; runtime code calls the binding's asynchronous `get()`. Once a secret is stored, its value is not available again through the dashboard or API. References:
- https://developers.cloudflare.com/secrets-store/
- https://developers.cloudflare.com/secrets-store/integrations/workers/
- https://developers.cloudflare.com/secrets-store/manage-secrets/

This binding model is suitable for a small number of platform root keys, but it is not by itself a dynamic per-workload `put/resolve/delete` store matching the current interface. No account secret, binding, API token or deployment was created.

A candidate free-first integration to evaluate is one root encryption key bound to the Worker through Secrets Store, with per-workload random secrets encrypted using AES-256-GCM and stored only as authenticated ciphertext in an existing data store. The root key must never enter D1, source control, request data or logs; ciphertext must bind the exact credential reference and version as additional authenticated data; key-versioned rotation and failure cleanup must be designed before use. This would change the current 'no secret material in D1' wording to 'no plaintext secret material in D1'; it is not implemented or approved as a production storage contract yet. Confirm actual account pricing/availability and select the ciphertext store before wiring the adapter.
## Revocation cleanup retry hardening — 2026-11-16

A revocation can commit in D1 while deletion from the external secret store fails. Previously, a subsequent revoke call saw the identity as already revoked and returned without retrying deletion. The service now loads the retained identity reference regardless of status; if status is already revoked, it retries the idempotent secret deletion and returns `already_inactive` only after cleanup succeeds. If a concurrent request wins the D1 status transition, the losing request also attempts idempotent cleanup rather than skipping it.

The quarantine error includes the non-secret reference. A regression proves that the first delete failure leaves the D1 identity revoked and bearer authentication denied, while a second call successfully deletes the secret without creating a second revocation audit event. CircleCI `ci/circleci: verify` passed for `38c46f0eac81b6ab472111335c4d511244fb4289`.

No production secret store is configured or invoked.

## Approved envelope-encryption architecture — 2026-11-16

Decision approved and recorded in `docs/AI-AGENT-WORKLOAD-SECRET-ENVELOPE-ENCRYPTION-ADR-20261116.md`. Per-workload credential secrets will be persisted in D1 only as authenticated AES-256-GCM ciphertext plus non-secret envelope metadata. The root key remains outside D1 and is supplied only to server-side runtime code. The envelope binds credential reference, workload, agent, version and schema discriminator as AAD. Key IDs are versioned; rotation must support old/new keys until all envelopes are migrated and verified. Root-key recovery is a production gate; losing the key without a tested recovery path makes affected secrets unrecoverable.

Cloudflare Secrets Store is a candidate root-key source, not an approved fixed dependency. It remains open beta with documented account limits and static Worker bindings. Validate account availability, pricing, binding behavior and recovery before production wiring. No Cloudflare account resource, binding, API token, production migration or deployment was created by this decision.

Implementation status at the time of the ADR: architecture approved; adapter, ciphertext schema, cryptographic tests and runtime binding were then pending. The adapter, schema and isolated tests have since been implemented as recorded below. Production runtime binding, key recovery, owner issuance/revocation routes and deployment remain pending. No plaintext fallback is permitted.

## Envelope adapter implementation — 2026-11-16

Implemented `migrations/0224_agent_workload_secret_envelopes.sql` and `src/lib/agents/d1-agent-workload-secret-envelope-store.server.ts`. The adapter uses Web Crypto AES-256-GCM, a fresh random DEK per credential, independent 96-bit nonces for DEK wrapping and credential encryption, and AAD bound to credential reference, workload ID, agent ID, credential version, purpose and root-key ID. D1 stores ciphertext, wrapped DEK, nonce and non-secret metadata only. The envelope table rejects updates; deletion remains idempotent for cleanup. Root keys are injected as base64url values from server-only configuration; the adapter supports an active root key plus explicitly supplied retiring keys for staged read compatibility.

Provisioning now passes workload/agent/version binding into the secret-store adapter. Resolution requires the trusted workload ID, credential reference and version from the registry row and fails closed on missing/mismatched metadata or GCM authentication failure. Tests now cover ciphertext storage, round-trip resolution, wrong-workload rejection, deletion and staged old-key reads. CircleCI `ci/circleci: verify` passed for adapter/key-rotation commit `f982038a022e928f7f8f3bfe4b75c3f674894216` and exact test commit `dd29ca5f1fd555d4ee21d8981ff52effbc7b19fb`.

Production binding, actual Worker/D1 runtime integration, key recovery process, bounded rewrap migration, owner routes and live issuance remain unimplemented. The Cloudflare Secrets Store account remains unconfigured.

## Envelope identity and integrity hardening — 2026-11-16

A follow-up code review found and corrected two reference-binding defects in the first adapter draft before production use: the put/resolve paths now consistently parse the version from their respective input reference fields, and root-key input bytes are zeroed only after Web Crypto has completed importing the key. The resolver now requires the trusted registry's agent ID in addition to workload ID, credential reference and version, and compares all of them with the immutable envelope metadata before decryption.

Regression coverage now includes wrong-agent rejection, ciphertext tampering (authentication failure), malformed root-key rejection, envelope update immutability, and staged reads using a retiring root key. The test fixture drops the immutability trigger only to simulate out-of-band ciphertext corruption; the production table trigger remains in force.

The follow-up test commit is 2134df96a558b6e6ea43e865d5b851a448de30b6; its exact-head CircleCI status is pending at the time of this update. The earlier corrected adapter commit b3142a98ffbf5b1d19e4f0301c66fad96f8da1a4 and agent-binding implementation commit 8d33a3b259704f56fca4f5d21c7c748bf5e2d366 have green ci/circleci: verify statuses.


## Bounded root-key rotation rewrap — 2026-11-16

Added `rewrapBatch(limit)` to the D1 envelope adapter. It selects a bounded set of envelopes using retiring root-key IDs, authenticates and unwraps each DEK with its old key, wraps the same DEK under the active root key with a fresh nonce, then atomically replaces the immutable envelope row using a D1 batch (delete + insert). Credential ciphertext remains unchanged; its AAD binds the immutable credential/workload/agent/version identity but is intentionally independent of the root wrapping-key ID. DEK-wrapping AAD includes the root-key ID, preventing cross-key substitution. The old root key must remain configured until all rows are rewrapped and counts are verified.

Tests cover a one-row rewrap, updated root-key ID, and successful resolution by a new runtime configured with only the new root key. CI verify passed for the implementation commit 0a2fdd36bdf807b23201b76b2a1e90f8d7af34c3 and rotation regression commit 5acec1304564d4756bb11250c8a16ff0101be84c; the latest test-fixture typing correction 6c8f6910a3b00715fdca5eeeceac763ce81529c6 is pending exact-head verification.


## Rewrap correctness and race hardening — 2026-11-16

A post-implementation review corrected the envelope resolver's AAD dispatch so decryption uses the same purpose-specific AAD contract as encryption: DEK unwrap includes the root-key ID, while credential-secret decryption binds the credential/workload/agent/version identity without the wrapping-key ID. This preserves successful staged rotation while preventing cross-purpose or cross-key substitution.

The bounded rewrap batch now makes replacement conditional on the immediately preceding delete having affected exactly one row. This prevents a stale selection from recreating an envelope that was concurrently deleted (for example, during credential revocation). The batch result is also checked pair-by-pair rather than estimating migrated rows from statement count. A dedicated race regression simulates deletion between selection and batch execution and asserts that the row remains absent.

Implementation commit: `19800d58a4ea2869e9a949c119559fdf7a43bafc` — CircleCI verify passed. Race-test commits: `49b87227c46d94bf926a528fdfc244641618b419` and `19eb4890253d6530a6834c2fb8053f1524771a0e`; CI status is being checked on the branch head. This remains isolated code/test coverage: no production key binding, production D1 migration, owner route, or deployment has occurred.


## In-memory credential secret minimization — 2026-11-16

A security review found that the bearer verifier imported the resolved HMAC secret into Web Crypto but left the resolver-returned byte buffer intact. The verifier now zeroes that caller-owned buffer immediately after key import, including the short-secret rejection path. The resolver contract explicitly requires a fresh, caller-owned buffer rather than a shared cache buffer. Tests assert zeroization on both successful import and undersized-secret rejection. The envelope writer also now zeroes its transient raw DEK if Web Crypto key import or subsequent encryption fails.

Verified implementation commits:
- `a520ab46e49142a40abc0e187e533a455c8cedd6` — verifier secret-buffer zeroization; CircleCI verify passed.
- `84ea1b83b347d545c9e889bd5013cb9184b72692` — success-path zeroization regression; CircleCI verify passed.
- `ceb0408688b7d1434ae7c48d8a848bf166f29093` — resolver fixtures return isolated buffers; CircleCI verify passed.
- `873f13784ae05fd95ec1a68b411a02da5ddc7b51` — DEK cleanup on import failure; CircleCI verify passed.
- `35e3e3a583c92ed7f68b24f68e9feb3187f09c80` — undersized-secret zeroization regression; CI was pending at the time this note was drafted.
- `cd867e767ecaea3f2a5c866ac0054a9562de29ff` — resolver ownership contract; CI status to be checked.

This reduces avoidable in-memory exposure; it does not guarantee immediate physical erasure of all runtime copies managed internally by the JavaScript engine or Web Crypto.


## Provisioning-secret lifetime minimization — 2026-11-16

The workload credential issuer now zeroes its generated raw HMAC secret buffer in an outer `finally` block on every exit path, including signing, secret-store and D1 failures. The secret-store implementation must persist/copy the bytes synchronously before its `put` promise resolves; the issuer then clears its transient buffer. A regression test captures the supplied buffer and verifies it is zeroed while the persisted test-store copy remains independently usable.

- Implementation: `6a2c9982e8f635c25e0bcc1ea4ed6e555041f30e` — CircleCI verify passed.
- Regression test: `1afc225d47251bc3ebcee5013c28eba2bf1de181` — CircleCI status pending at the time this note was drafted.


## Root-key configuration lifetime minimization — 2026-11-16

The D1 envelope-store instance no longer retains the configuration object containing base64url root-key material. It copies only the active non-secret key ID and retains imported non-extractable Web Crypto key handles; encoded active/retiring key strings remain constructor-local rather than becoming long-lived instance properties. Decoded raw key buffers continue to be cleared after import resolves. This reduces avoidable in-memory copies but does not claim physical erasure of immutable JavaScript strings or engine-managed memory.


## AAD tuple canonicalization guard — 2026-11-16

The envelope AAD uses a delimiter-separated tuple. To prevent delimiter injection from making distinct identity tuples encode to the same byte sequence, the adapter now rejects the delimiter in credential references, workload IDs and agent IDs before encryption or resolution. The root-key ID already uses a strict character allowlist that excludes the delimiter. Regression coverage was added for each identity field. Implementation commit `2aaafc26f8ca5e522ce91aa610bca523791ae719` passed CircleCI verify; the focused delimiter regression `fc867df1b6b72d9f56368e06ced3782cd12b7a00` was pending at the time this note was drafted.
