# AI Agent Verifier Credential Quarantine — 2026-11-16

## Scope

This checkpoint records independent-verifier credential security work on `fix/commission-reserve-terminal-states`.

## Implemented

- Migration `0225_agent_verifier_secret_envelopes.sql`: AES-256-GCM encrypted-at-rest verifier secrets, wrapped per-credential DEKs, non-secret metadata and immutable rows.
- Verifier envelope AAD binds credential reference/version, verifier ID/version, grant ID, attempt ID and effect ID.
- Protected Worker root-key configuration is shared with the workload envelope adapter; no root key or plaintext verifier secret is stored in D1.
- Bounded root-key rewrapping changes only wrapped DEKs and leaves secret ciphertext unchanged.
- Owner-only same-origin issuance returns a 30–180 second bearer once in the authenticated response. UI clears it after copy or dismissal. It is excluded from overview and audit details.
- Owner-only revocation disables D1 authority first and deletes the envelope through a key-independent adapter.
- Migration `0226_agent_verifier_secret_quarantine.sql` records failed cleanup using non-secret references and retry metadata.
- Provisioning and revocation record failed cleanup in quarantine.
- Owner-only quarantine listing and retry endpoints; recovery is audited. The owner console exposes pending entries and a retry action.

## Verified CI

CircleCI verify passed for:
- `71241d3bbd1d7bb0d66ac36eb877f9c5f315f137` — quarantine migration.
- `f30db521ff80b3db66a2ce87cec0d427e86bcca2` — quarantine recorder.
- `eb5faf1e2335c12a2b22038d415907a368629e49` — provisioning cleanup quarantine.
- `f0013af0c583bc85304a9834570467acedb1937e` — revocation cleanup quarantine.
- `9becb9dac1fd57315d484d5452c659d33a34035e` — audited cleanup recovery service.
- `efb1f279b61b6d94aa6075de9549873e00453115` — revocation retry reconciles quarantine state.
- `8f4b64d1a40586418a9ddd8567901387c3d13c85` — owner-only list/retry API.
- `1a929f292dde117c1a0419de125bc607d57b49df` — owner quarantine console.
- `56c874905ab0b144bf599926020840d28e9bacb3` — owner API/UI contract regression.
- `dac413699ecfa64d51e52d6c596acb199d5c9f49` — quarantine recovery regression.

## Still gated

- `3f30c882341326384b010045476a5bab69c93da0` adds a regression for partial secret-store writes followed by deletion failure; CircleCI verify passed.
- No production D1 migrations, Cloudflare root-key secrets, live external verifier registration, or deployment were performed.
- Production alerting, runbook and scheduled quarantine sweeps remain future work.
