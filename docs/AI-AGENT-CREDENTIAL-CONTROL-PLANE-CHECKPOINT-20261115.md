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

## Idempotency and secret-store integration findings — 2026-11-16

- [x] Provisioning checks the audit idempotency key before version allocation; a replay is rejected without creating a new secret or consuming a credential version. The final D1 unique constraint remains the concurrency backstop.
- [x] Secret-store cleanup warnings now include the non-secret credential reference, so operators can identify the item requiring quarantine.
- [x] Revocation remains effective in D1 even when secret deletion fails; the warning identifies the retained secret reference, and bearer verification denies the revoked identity before resolving any secret.
- [x] CircleCI `ci/circleci: verify` passed for `9d2a31901523bb3bbb32b17f0c5f202df6c161bc`.
- Platform review found Cloudflare Secrets Store is currently open beta, has a 100-secret account limit, and is consumed through statically configured Worker bindings. It can host a root key but is not directly a dynamic per-workload secret store. No secret or binding was created.
- The provider-neutral versioned envelope-encryption design was explicitly approved on 2026-11-16 and implemented behind the server-only secret-store abstraction. Cloudflare Secrets Store remains only a candidate root-key provider; no provider account or binding has been configured.
- [x] Revocation retries secret deletion when D1 already records the identity as revoked; failed cleanup no longer becomes a permanent no-op. The retry path preserves one revocation audit event and remains fail-closed for bearer verification. CircleCI passed for `38c46f0eac81b6ab472111335c4d511244fb4289`.

## Architecture decision approved — 2026-11-16

- [x] Approved provider-neutral envelope encryption: AES-256-GCM per credential secret; D1 stores authenticated ciphertext and non-secret envelope metadata only; root key remains outside D1.
- [x] Recorded key versioning, AAD binding, fail-closed behavior, rotation, recovery and verification gates in `docs/AI-AGENT-WORKLOAD-SECRET-ENVELOPE-ENCRYPTION-ADR-20261116.md`.
- [x] Implemented and tested migration 0224 plus the D1 AES-256-GCM envelope adapter behind the server-only secret-store abstraction.
- [ ] Validate root-key provider availability/pricing and runtime binding; Cloudflare Secrets Store remains a candidate only because it is open beta and uses static bindings with current account limits.
- [x] Implemented bounded root-key DEK rewrapping and staged old/new key reads with race-safe conditional replacement; production key recovery and Worker/D1 integration still require validation before use.

The approval authorizes implementation of the architecture, not production resource creation, production migration/deployment, owner issuance routes, or live credential provisioning.

## Envelope adapter implementation update — 2026-11-16

- [x] Added migration 0224 for immutable per-workload AES-GCM ciphertext envelopes and non-secret binding metadata.
- [x] Added server-only D1 envelope adapter with per-secret DEK, independent nonces, AAD identity binding, fail-closed resolution, idempotent deletion, and active/retiring root-key read support.
- [x] Provisioning now passes workload ID, agent ID and credential version to the storage adapter.
- [x] Added round-trip, ciphertext-at-rest, wrong-workload and staged-key-rotation regression coverage.
- [x] CircleCI `ci/circleci: verify` passed for adapter/key-rotation commit `f982038a022e928f7f8f3bfe4b75c3f674894216` and exact test commit `dd29ca5f1fd555d4ee21d8981ff52effbc7b19fb`.
- [ ] Actual Cloudflare Worker/D1 binding, provider account validation, tested key recovery, and bounded rewrap/retirement workflow remain open.

No production D1 migration, account secret, binding, deployment, owner issuance route or live credential issuance has occurred.

## Envelope security review closure — 2026-11-16

- [x] Corrected purpose-specific AAD dispatch in envelope decryption; DEK unwrap binds the root-key ID, while credential-secret AAD remains stable across root-key rewrap.
- [x] Made rewrap replacement conditional on the immediately preceding delete affecting one row, preventing a stale rewrap batch from resurrecting an envelope deleted concurrently.
- [x] Added a dedicated race regression for deletion between envelope selection and the rewrap batch.
- [x] CircleCI verify passed for implementation commit `19800d58a4ea2869e9a949c119559fdf7a43bafc`, race-test commits `49b87227c46d94bf926a528fdfc244641618b419` and `19eb4890253d6530a6834c2fb8053f1524771a0e`, and the initial security-review documentation commit `821e600e8f3f3d07853c701e9b4893e5d315d1ea`.
- [ ] Production root-key binding, recovery drill, owner-authenticated issuance/revocation API, one-time delivery channel, production migration and deployment remain open.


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


## Follow-on in-memory and AAD hardening — 2026-11-16

- [x] Verifier-resolved HMAC secret byte buffers are cleared immediately after Web Crypto key import; undersized resolver buffers are cleared before rejection. Resolver contract now requires a caller-owned copy.
- [x] Provisioning clears the generated raw HMAC secret buffer in an outer `finally` on success and failure.
- [x] Envelope-store instances retain only the active non-secret key ID and imported CryptoKey handles, not the encoded key-source configuration object.
- [x] Delimiter-bearing credential references, workload IDs and agent IDs are rejected so the delimiter-separated AAD tuple cannot be ambiguously encoded.
- [x] Exact-head CircleCI verify passed for implementation/test commits `a520ab46e49142a40abc0e187e533a455c8cedd6`, `84ea1b83b347d545c9e889bd5013cb9184b72692`, `ceb0408688b7d1434ae7c48d8a848bf166f29093`, `873f13784ae05fd95ec1a68b411a02da5ddc7b51`, `35e3e3a583c92ed7f68b24f68e9feb3187f09c80`, `cd867e767ecaea3f2a5c866ac0054a9562de29ff`, `6a2c9982e8f635c25e0bcc1ea4ed6e555041f30e`, `1afc225d47251bc3ebcee5013c28eba2bf1de181`, `ced0a3ded3c263365b9cb41188ccb57fa3c33c86`, `2aaafc26f8ca5e522ce91aa610bca523791ae719`, `fc867df1b6b72d9f56368e06ced3782cd12b7a00`, and this checkpoint update.
- [ ] Production root-key binding/provider validation, independently tested key recovery, owner issuance/revocation API and one-time delivery, actual Worker/D1 integration and production migration remain open.


## Protected Worker root-key runtime factory — 2026-11-16

A server-only construction path now connects the provider-neutral D1 envelope adapter to protected Worker environment secrets without accepting key material from request data:

- `SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID`: active non-secret key identifier.
- `SWENETR_AGENT_ENVELOPE_ROOT_KEY_BASE64URL`: active 256-bit root key, to be configured as a protected Worker secret.
- `SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS_JSON`: optional bounded JSON map of retiring key IDs to protected base64url key values during staged rotation.

The pure configuration factory validates required fields, JSON shape, key-ID syntax, entry count and input size; the runtime accessor obtains D1 and values only from server-side `bindings()`. The factory does not create or configure Worker secrets, does not provide a plaintext fallback, and does not itself issue credentials. The retiring-key map is intended for a controlled rotation window and must be removed after a verified rewrap and recovery drill.

Implementation:
- `c8933f82af230232eda8d24d0fe6c5d125f47484` — pure configuration factory; CircleCI verify passed.
- `7dc2f32d5dfb23ca1a4e05decced1afb44d40b97` — protected Worker binding declarations; CircleCI verify passed.
- `897548022b35e878f3b7f654e94b8be9c9899534` — separated pure config from Worker runtime import; CircleCI verify passed.
- `4c773bb3509762c7da8e91af880f7ad7b035a48b` — server-only runtime accessor; CircleCI verify passed.
- `47ea6cf08e341d2e033ca4cd893da82e6b79f606` — configuration tests; CI pending at documentation time.

No actual Worker secret, account binding, production D1 migration, one-time delivery route, or deployment was created. The key variables remain unconfigured until the user explicitly authorizes environment provisioning.


## Owner-authenticated revocation API and protected Worker key factory — 2026-11-16

- [x] Added a pure, testable factory that validates protected Worker key configuration and constructs the D1 envelope adapter.
- [x] Added server-only runtime accessor using the actual D1 binding and Worker environment; key material is never read from request data.
- [x] Declared active key ID, active 256-bit key, and bounded retiring-key JSON configuration in the server-only binding type.
- [x] Added a key-independent D1 envelope deleter. This is deliberate: revocation must remain possible even when encryption-key configuration is missing or unavailable; deleting an envelope does not require decrypting it.
- [x] Added owner-authenticated `revokeAgentWorkloadCredential` server function. It derives `actorUserId` only from the live owner session and invokes the existing audited revocation primitive.
- [x] Added contract coverage proving the revocation API does not accept actor/owner identity from the client, and a deletion test proving repeated envelope deletion works without root-key configuration.
- [x] CircleCI verify passed for implementation commits `c8933f82af230232eda8d24d0fe6c5d125f47484`, `7dc2f32d5dfb23ca1a4e05decced1afb44d40b97`, `897548022b35e878f3b7f654e94b8be9c9899534`, `4c773bb3509762c7da8e91af880f7ad7b035a48b`, `47ea6cf08e341d2e033ca4cd893da82e6b79f606`, `b1665fa47f16093d25768fd32c0f5795dafaea8f`, `b3b42915de55618001f178df3018ef7756369188`, `5921bb5704fef633465c9d688e9273e6b12dc5fd`, and `d9a5ef5e5e087ac0bcc907bb132dbb589e6e67d6`.
- [ ] Owner UI for revocation and an owner issuance workflow with secure one-time bearer-token delivery remain open. No issuance API currently returns bearer material to a browser.
- [ ] Protected Worker secrets must still be configured explicitly in the deployment environment; this work only adds the validated code path and binding declarations.
- [ ] Production migration/deployment and independent key recovery drill remain unperformed.


## Owner workload revocation console — 2026-11-16

- [x] Added a metadata-only workload identity table to the owner control-plane page, including agent, workload ID, credential version, lifecycle state and expiry. It does not display bearer tokens, credential references or key material.
- [x] Added an explicit confirmation step before revocation.
- [x] The UI calls the owner-authenticated server function; actor identity is derived from the live configured-owner session.
- [x] The deletion adapter is independent of root-key availability, so owner revocation can still invalidate the D1 identity and remove the envelope when encryption configuration is unavailable.
- [x] CircleCI verify passed for owner revocation API and UI commits `b3b42915de55618001f178df3018ef7756369188`, `5921bb5704fef633465c9d688e9273e6b12dc5fd`, `d9a5ef5e5e087ac0bcc907bb132dbb589e6e67d6`, `2d5d9d52dcb3f94ee25deb0e607ed9b9d161ebd0`, and `c93b28378f603951a41857a764b9a9a6784f6b0e`.
- [ ] The final UI confirmation refinement commit `3c132a313a7bab8aa55ab901e59f3abeb8512883` was pending at the time of this note.
- [ ] Credential issuance remains intentionally unavailable through browser APIs until the one-time token delivery boundary and CSRF/origin protections are explicitly implemented and reviewed.


## Same-origin protection for owner credential revocation — 2026-11-16

The owner revocation server function now rejects requests without a valid HTTP(S) Origin matching the request Host before checking the owner session or performing mutation. This adds a same-origin gate to the credential-revocation operation; the owner identity remains derived from the live session and protected owner binding. The UI also requires an explicit confirmation before invoking the operation.

- [x] Same-origin guard implementation: `723dcea6178f5a943005913291c7f7d66804ab81` — CircleCI verify passed.
- [x] API contract regression: `b0f86279efd3ac1bb0a002eb3a2f6a8b43b0f313` — CircleCI verify passed.
- [ ] Apply a consistent CSRF/origin policy to any future owner issuance or other credential-mutating endpoint before exposing it.


Final CI confirmation for the owner-console revocation refinement and architecture status update:
- `3c132a313a7bab8aa55ab901e59f3abeb8512883` — CircleCI verify passed.
- `3420a476beb93c7b2c5844f2a13b4e9df9029c30` — CircleCI verify passed.


Owner-console confirmation assertion:
- [x] `1c12544f4cc8a19243a1ca335aa2e2262e314e28` — CircleCI verify passed; the contract suite now asserts the explicit browser confirmation before owner credential revocation.


## Independent verifier credential memory hygiene — 2026-11-16

A review of the separate verifier credential issuer found that its generated 256-bit HMAC secret remained in the provisioning function's byte buffer after signing and secret-store persistence. The issuer now encloses the complete post-generation lifetime in `try/finally` and zeroizes that buffer on every exit path, including signing, storage, and D1 failures. The secret-store contract must consume/copy or encrypt the supplied bytes before its `put` promise resolves; it must not retain the caller-owned buffer as its only stored copy.

- [x] Implementation: `6747668ab9114b3aaec7b705d4f955957af64898` — CircleCI verify passed.
- [ ] Regression coverage: `eb474eb941726efdc871a05829af808e190943f7` — CI pending at checkpoint.
- [ ] The verifier secret store remains an injected interface; a concrete encrypted-at-rest Worker/D1 adapter and owner issuance/delivery route are not yet implemented. The workload envelope adapter is not automatically interchangeable with verifier credentials because verifier identities and lifecycles have a different binding contract.


## Verifier credential cleanup and authentication-buffer hardening — 2026-11-16

A further review identified two verifier-specific secret-lifetime gaps:
1. The verifier issuer previously attempted cleanup only after `put` resolved. A secret store that partially wrote and then rejected could leave an orphaned secret. Cleanup is now attempted whenever a write is attempted, and an unconfirmed cleanup error includes only the non-secret credential reference for quarantine.
2. The verifier authentication resolver's returned secret buffer remained in memory after HMAC key import. It is now caller-owned, zeroized in `finally`, and undersized buffers are cleared before rejection.

Regression coverage now checks partial-write cleanup, provisioning-buffer zeroization, successful authentication-buffer zeroization, and undersized-buffer zeroization.

- [x] Partial-write cleanup implementation `f33b0e5d71637066a2559fc6d57fd79bef51e377` — CircleCI verify passed.
- [x] Partial-write cleanup test `66174edb224e7cf4e29d6242cc97f2dc5d6c0c20` — CircleCI verify passed.
- [x] Authentication resolver zeroization implementation `184804e88a7d38088baef296fef97a9687722ef5` — CircleCI verify passed.
- [x] Authentication zeroization tests `019c46a437be889e1e47820ab750c6032325bac3` — CircleCI verify passed.


## Encrypted independent-verifier secret store — 2026-11-16

The verifier credential path previously had only an injected secret-store interface. It now has a concrete D1 AES-256-GCM envelope implementation, using the same protected Worker root-key configuration but a separate verifier-specific table and authenticated identity tuple.

- [x] Migration `0225_agent_verifier_secret_envelopes.sql` creates immutable envelope rows with ciphertext, wrapped DEK, nonce, root-key ID and non-secret verifier/grant/attempt/effect metadata.
- [x] Verifier envelope AAD binds credential reference/version, verifier ID/version, grant ID, attempt ID and effect ID; wrong-context resolution fails closed.
- [x] Provisioning passes the exact grant/attempt/effect binding to the store before D1 credential registration; authentication passes the token's validated claims to the resolver and compares every field against the envelope.
- [x] Runtime factory and Worker accessor construct the verifier store from the protected root-key bindings; no root key or plaintext secret is stored in D1.
- [x] Added a key-independent deletion adapter for revocation during key-configuration outages.
- [x] Added bounded DEK rewrapping to the active root key without changing verifier secret ciphertext, plus a new-key-only read-back test.
- [x] CI passed for verifier identity-binding changes `2d9a9a4deb43c2503a809f695614bafe9b9f463a`, `4aabf3e44ada7173f49d6e16d586f41c671ba9e0`, migration `86e2cc9229c5ab0aa6903f90cf948e64939eb856`, adapter `18241ffbaee73a375a642876fb3818dbd70fb719`, factory `04c8095461bca4a8715e382e347ab3e24cc47763`, runtime accessor `dea393821d6de900d4f05222dc7cc562dfe5845b`, envelope tests `0e145de089517866710b91152868a3747246121d`, deletion adapter `9824bdaaa379da69d9c2ae2210dd7b8f7e818aa1`, deletion regression `19a7bf76c615117f9076f2646fd0a86e1bd98580`, and rewrap implementation `9252828655911b8ff9a01e0af303c475d7a4d9e7`.
- [x] Rewrap regression `378156ee55093d4d46f171064412acc7f4c591cc` — CircleCI verify passed.
- [ ] No production migration or secret configuration has been applied. Owner-authorized verifier issuance/revocation routes and secure one-time delivery remain separate work.


## Owner-managed verifier revocation — 2026-11-16

- [x] The owner overview now includes verifier credential metadata (verifier/version, credential version, source system, status and expiry) without exposing credential references or secrets.
- [x] Added a same-origin, owner-session-authenticated verifier credential revocation server function.
- [x] Revocation uses the key-independent verifier envelope deleter, so D1 revocation and envelope cleanup do not require decrypting the secret or loading root keys.
- [x] Added an owner-console table with explicit confirmation before revoking a verifier credential.
- [x] API, UI and secret-deletion wiring commits passed CircleCI: `bf25e62b5fae4556ddf3ab216d601f7fa0bc4777` and `ae7878ae06f2c6f020686e443685cf90589dbf10`; contract regression `0a6b9ac2bea91d172b67934b577b1af158044696` also passed.
- [x] Contract regression `0a6b9ac2bea91d172b67934b577b1af158044696` — CircleCI verify passed.
- [ ] No verifier issuance endpoint or one-time bearer delivery is exposed. No production migration, protected secret configuration or deployment has been performed.


Additional end-to-end coverage:
- [x] `41acd17365b19d6b506883faed4f76084805e80b` exercises real verifier issuance into the encrypted D1 envelope adapter followed by bearer authentication through the same adapter; CircleCI verify passed.


## One-time owner issuance and delivery — 2026-11-16

- [x] Added a POST server function for verifier credential issuance. It enforces same-origin and derives the actor exclusively from the live configured-owner session.
- [x] Server constructs the D1 AES-GCM verifier envelope store from protected Worker bindings; request data cannot supply issuer, audience, secret, key, or actor identity.
- [x] The API returns only the short-lived bearer once in the authenticated issuance response. The bearer is not included in the owner overview, D1 metadata, or audit details.
- [x] Owner console now collects the exact verifier/version, grant, attempt, effect and 30–180 second lifetime; it requires explicit confirmation and clears the token from page state after copy or dismissal.
- [x] The endpoint and UI are covered by contract assertions. Implementation commits: `8ae8d70df8cc906c41209ec7687efd74df8ac03a` and `b432f8cc9edbd8a7c6e51c348d80cddf1270700a` — CircleCI verify passed.
- [ ] Contract regression `d5888051464c745def6a07ef36ed302c1240dcc4` — CI pending at checkpoint.
- [ ] No production root key or Cloudflare binding is configured, no production D1 migration is applied, and no external verifier has received a live credential.


## Workload cleanup quarantine — 2026-11-17

- [x] Added durable workload-secret quarantine for provisioning and revocation cleanup failures; reference-only metadata, immutable identity, monotonic retry state and retained history.
- [x] Added explicit server-side retry cleanup and audited pending-to-recovered transition; repeated revocation now completes an existing pending quarantine.
- [x] Tests cover failed deletion, failed audit atomic rollback, retry attempts, recovery, idempotent replay and immutable/no-regression guards.
- [x] Exact code/test commit `13e247f903cbfe3e1f578f76500293ccde761a98` and documentation commit `da7f7cd7ca25ab22a7aea5cb6e821c04b8d5bebb` passed CircleCI verify.
- [ ] No automatic cleanup scheduler/public endpoint, production migration, live secret binding, or deployment is enabled.
