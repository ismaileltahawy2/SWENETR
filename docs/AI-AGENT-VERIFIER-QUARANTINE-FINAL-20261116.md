# AI Agent Verifier Credential Quarantine — Final Checkpoint — 2026-11-16

This checkpoint supersedes the earlier draft for branch `fix/commission-reserve-terminal-states`.

## Implemented

- AES-256-GCM D1 envelope storage for independent-verifier secrets; plaintext secrets and root keys are not stored in D1.
- AAD binds verifier ID/version, credential version, grant ID, attempt ID and effect ID.
- Bounded root-key rewrapping with unchanged secret ciphertext.
- Owner-only same-origin issuance; short-lived bearer returned once in the authenticated response and cleared from UI after copy/dismissal.
- Owner-only revocation; D1 authority is revoked before secret deletion and deletion does not require encryption keys.
- Durable quarantine for failed cleanup, using only a non-secret reference and recovery metadata; quarantine creation is now atomically paired with an audit event identifying the authenticated owner.
- Owner-only quarantine listing and retry; successful recovery is audited.
- Provisioning cleanup failures and revocation cleanup failures both enter quarantine; revocation retries close the quarantine record when deletion succeeds.
- Migration `0227_agent_verifier_credential_version_allocator.sql` adds atomic monotonic credential version allocation.
- Migration `0228_agent_verifier_credential_version_reservations.sql` records every reserved version and updates the credential insert guard, allowing concurrent reservations to commit out of order without reusing versions.
- Concurrent provisioning regression deliberately delays version 2 so version 3 attempts to commit first.
- Root-key initialization, rotation, recovery, quarantine and rollback procedures are documented in `docs/AI-AGENT-ENVELOPE-ROOT-KEY-OPERATIONS-20261116.md`; this is a runbook, not a production setup.

## CircleCI verify — success

- `71241d3bbd1d7bb0d66ac36eb877f9c5f315f137` — quarantine migration.
- `f30db521ff80b3db66a2ce87cec0d427e86bcca2` — quarantine recorder.
- `eb5faf1e2335c12a2b22038d415907a368629e49` — provisioning cleanup quarantine.
- `f0013af0c583bc85304a9834570467acedb1937e` — revocation cleanup quarantine.
- `9becb9dac1fd57315d484d5452c659d33a34035e` — audited cleanup recovery service.
- `efb1f279b61b6d94aa6075de9549873e00453115` — revocation retry reconciliation.
- `8f4b64d1a40586418a9ddd8567901387c3d13c85` — owner-only list/retry API.
- `1a929f292dde117c1a0419de125bc607d57b49df` — owner quarantine console.
- `56c874905ab0b144bf599926020840d28e9bacb3` — owner API/UI contract test.
- `dac413699ecfa64d51e52d6c596acb199d5c9f49` — quarantine recovery test.
- `3f30c882341326384b010045476a5bab69c93da0` — partial provisioning write + failed deletion quarantine test.
- `29624dd5e77449c9fe827dffe1e3df02cbd21095` — revocation retry closes quarantine test.

## Additional CircleCI verify — success

- `42266feac2725643cf8a72a37dacc4630bf6e2a7` — quarantine creation and audit are one D1 batch.
- `39cf511db464879099f071090e1fdda3e9a9e592` — provisioning passes the authenticated actor into quarantine audit.
- `32d760666ac5d57e0edeb1b307cac8ff2697560d` — revocation passes the authenticated actor into quarantine audit.
- `fd035b301ace74189ee67e69fdbc0b7cf3085d8c` — provisioning quarantine audit contract regression.
- `919ec8a706442e6fea58d84d2b1d4099478461f6` — atomic credential allocator migration.
- `5decca663192a5a8b2e5b08242770ff0d1445900` — provisioning uses atomic allocator.
- `bd72e3b565211137a861679dd8f62abb0e79e2c4` — reservation ledger and concurrency-safe insert guard.
- `0e05965931b68e0f3fc18481e9732103561372af` — reservation migration fixture.
- `32626d197ced284d9a25caecbbc9cd88777fe87a` — out-of-order concurrent provisioning regression.
- `a9cb51ded2460ff83dbd11f2b57c1dff3ba6df38` — failed issuance retains its allocated version reservation; CircleCI verify passed.
- `90167a070363afd2054508dbe5cdfa7eb4c382c5` — fixture now seeds legacy credentials before allocator/reservation migrations, validating migration backfill; CircleCI verify passed.
- `1209580a4461d17421e8305f2b505de2bbf6dcf8` — root-key operations runbook.

## Verifier provisioning idempotency hardening — 2026-11-16

- The provisioning service now checks whether an idempotency key has already been used before reserving a credential version or writing secret material. Sequential retries are rejected before secret-store interaction.
- The D1 unique constraint remains the final concurrency backstop. If two concurrent requests pass the preflight check, only one credential insert can commit; the losing request cleans up its newly written secret.
- Regression tests cover sequential replay without another secret write and concurrent duplicate requests leaving one durable credential and cleaning up the losing secret.
- Implementation commit: `7fd4450b269eac157ad2f16c4f63886420926fc0`; CircleCI verify passed.
- Sequential replay test commit: `1afcd74af43730a093a79b0c3dfecc1d418a0eb2`; CircleCI verify passed.
- Concurrent collision regression commit: `c574bdd1b98dabe4d3744e3b65f6cce6614e8952`; CircleCI verify passed.

## One-time bearer response cache protection — 2026-11-16

- The owner-authenticated verifier issuance handler now sets `Cache-Control: private, no-store` and `Pragma: no-cache` after same-origin validation and before owner authorization, secret-store access, or credential issuance.
- This prevents compliant browser, proxy and edge caches from retaining the one-time bearer response. It supplements, but does not replace, short token expiry, owner authorization, same-origin checks, and the owner UI's automatic token clearing.
- API contract tests assert both headers are set on the issuance handler before provisioning.
- Implementation commit `8df09073f0475842d3737455edfd662f4d632e17` and contract test commit `d0f737074e1160bdca41a9085dbbfd7c858c9ea8` passed CircleCI verify.

## One-time bearer browser lifecycle hardening — 2026-11-16

- The owner console now clears the one-time verifier bearer from React state on the browser `pagehide` event, with listener cleanup when the token is hidden or the component unmounts.
- This complements the existing short-expiry timer, explicit hide action, and copy-then-hide action. The bearer is not persisted in local/session storage.
- API/UI contract regression covers pagehide listener registration and removal.
- Implementation commit `2256b6c1d0ed25fff4de9060a59939270b1bc6d4` and test commit `fed1be9f2508d86049c7a7f4d4a87c1b7de25fff` passed CircleCI verify.

## Quarantine recovery failure-path regression — 2026-11-16

- Added a regression proving that a failed secret-store deletion does not transition a quarantine record to `recovered` and does not emit a recovery audit event.
- The test asserts the record remains `pending` with no recovery timestamp. This preserves retry eligibility until deletion is actually confirmed.
- Test commit `02fa7aa474c86cc848b2ba04b79c0bae0139904f` passed CircleCI verify.

## Verifier provisioning audit metadata precision — 2026-11-16

- Renamed the audit detail flag from the ambiguous `secretMaterialPersisted` to `plaintextSecretMaterialPersisted`. The credential secret is stored through the encrypted secret-envelope adapter; the audit flag now explicitly states only that plaintext secret bytes are not persisted in the audit/D1 record.
- Added a regression asserting the provision audit contains the explicit plaintext flag and excludes both the bearer token and raw secret field.
- Implementation commit `5faa235f58d3979b75456f30a594c1a1607765b6` and test commit `5ebdde9268d63ebb5707576f0a3dace352490043` passed CircleCI verify.

## Explicitly not performed

- No production D1 migration was applied.
- No Cloudflare production root-key secret or binding was created.
- No live external verifier was issued a production credential.
- No deployment or public release occurred.
- Production alerting and scheduled quarantine sweeps remain future work.

## Owner console hardening — 2026-11-16

- Fixed the owner-console refresh path to bind the quarantine-list result before updating quarantine state; added a contract regression for the four-way refresh result.
- Added automatic removal of the one-time verifier bearer from the owner page when its short expiry is reached, with timer cleanup when the token changes or the component unmounts.
- CircleCI `ci/circleci: verify` passed for `aa20feef0ac68bfc3c1885d38fdabb473d795408`, `3265192a9c09af32a78b68b65749b01b16007df7`, `360c087c0c81647ddd236c040962b4e53ccd8b24`, and `dcfafa5fd114d074a3ae94872124900639a505ef`.

## Bearer-expiry display correction — 2026-11-16

- The owner console previously used the credential's long-lived `expiresAtEpochSeconds` to hide the one-time bearer. This could leave an already-expired short-lived bearer visible in the page.
- The provisioning service now returns `bearerExpiresAtEpochSeconds` separately from the persisted credential expiry; the owner API forwards it and the UI uses it for the automatic hide timer.
- Added service-level assertions that the bearer expiry matches its 90-second issuance lifetime while the underlying credential expiry remains later, plus an API/UI contract regression preventing the old field from being reused.
- The bearer expiry is a display-hygiene control only. Authentication remains enforced server-side from signed token claims and credential/grant state; browser clock accuracy does not alter server-side expiry enforcement.
- Code commits: `5e2c1e78b89820f1d700b7daea365eab4481772f`, `60a5fbe47e060f8618584b8432bf9c8d19d6536a`, `b71621186ed18a2956e413c9d987fb0c5c383ae4`, `a5ec4dec62cdbcfa041f4eb2fdea45f5e764ca23`, `65b3b08cbd8f084a0fae956c4752457f70ef22b5`.

