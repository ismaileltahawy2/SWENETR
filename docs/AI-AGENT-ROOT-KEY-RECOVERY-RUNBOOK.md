# SWENETR Agent Envelope Root-Key Recovery Runbook

Status: operational design only — not yet executed against a provider or production environment.

Last reviewed: 2026-11-17

## 1. Purpose and safety boundary

This runbook defines the minimum custody, backup, restore, and recovery-drill requirements for the AES-256-GCM envelope root keys used by workload and verifier credential envelopes.

The root key is a recovery dependency. D1 contains wrapped DEKs and ciphertext, not enough material to recover credentials without the corresponding root key. Loss of every usable copy of a root key makes envelopes encrypted under that key unrecoverable.

This document does not create provider resources, export or copy key material, configure Worker bindings, issue credentials, revoke credentials, retire keys, or deploy code. No provider is assumed to support key export or backup; its documented recovery capabilities must be validated before selecting it.

## 2. Custody invariants

- Root-key material must never be stored in Git, D1, application tables, issue trackers, chat, tickets, ordinary file storage, browser storage, logs, CI variables exposed to build steps, or audit payloads.
- Use a cryptographically secure 256-bit random key and the canonical base64url encoding required by the runtime adapter. Do not derive a production root key from a password, repository identifier, timestamp, or human-readable phrase.
- Keep the active key and each retiring key under distinct immutable key IDs. Never reuse an ID for different key material.
- Maintain at least two independently recoverable protected copies only if the selected provider's supported backup/export mechanism permits this without weakening custody. If independent recovery cannot be demonstrated, production use remains blocked.
- Restrict access to the minimum custodians and runtime identities. Human recovery access must be separately authenticated, logged, and reviewed. Do not place key material in a shared document or routine deployment artifact.
- Separate key custody from D1 backups. A database backup without its corresponding root-key recovery material is not a complete credential-recovery backup.
- Record only non-secret metadata in the key inventory: key ID, purpose, creation date, activation date, retirement state, custodian roles, backup mechanism identifier, last successful restore-drill date, and approval evidence. Never record key bytes, encoded values, fingerprints that are used as secret substitutes, or recovery codes.

## 3. Before approving a provider

Verify from current provider documentation and an account-level non-production test:

1. Whether key material can be backed up and restored using a supported secure mechanism.
2. Whether backup copies are encrypted and access-controlled independently of the runtime binding.
3. Whether the provider supports immutable/versioned identifiers and controlled access revocation.
4. Whether restore can occur without exposing key bytes to application logs, build logs, shell history, or ordinary operator workstations.
5. Whether the Worker runtime can read the restored key using the same server-only binding contract.
6. Whether account limits, pricing, availability, beta status, regional restrictions, and recovery SLAs are acceptable.

If the provider cannot support an independently tested recovery path, do not bind production credentials to it. Select another approved KMS/secret manager or explicitly accept unrecoverability through a separate owner decision; do not silently treat a single live binding as a backup.

## 4. Non-production recovery drill

Run only in an isolated non-production account, D1 database, and secret store with synthetic credentials.

1. Create a fresh non-production root key outside the repository and record only its non-secret key ID in the inventory.
2. Configure the active server-only binding and create at least one synthetic workload envelope and one synthetic verifier envelope.
3. Confirm both credentials resolve correctly through the Worker runtime. Confirm D1 contains only ciphertext, wrapped DEKs, nonces, algorithm/schema metadata, key IDs, and authenticated identity metadata.
4. Create a protected backup using the provider's documented supported process. Do not copy key material into the repository, D1, CI, or this runbook.
5. Simulate loss of the active binding in the isolated environment. Confirm reads fail closed and no plaintext fallback occurs.
6. Restore the key into a separate isolated recovery binding using the documented break-glass procedure.
7. Resolve both synthetic envelopes and compare the returned bytes inside the test harness only. Do not print or persist the synthetic secret values in logs.
8. Verify that a wrong key, wrong key ID, or missing key still fails authentication and that no secret bytes are returned.
9. Capture evidence consisting only of run IDs, key IDs, timestamps, status, and sanitized failure codes. Have a second reviewer verify the evidence and custody controls.
10. Destroy isolated test credentials and temporary copies according to the provider's documented secure deletion procedure; retain only sanitized drill evidence.

A drill passes only if restore succeeds without exposing key material and both workload and verifier envelope resolution succeed after restore.

## 5. Rotation and retirement sequence

1. Provision a new root key externally with a new immutable ID.
2. Deploy a Worker version that can read both the new active key and the old retiring key, while all new writes use only the new active key.
3. Prove rollout convergence and drain every old Worker instance capable of writing with the retiring key.
4. Run bounded workload and verifier DEK rewrap batches. Keep the old key available throughout migration.
5. Verify each batch's returned migrated/remaining counts and verify both envelope families can resolve the migrated synthetic/approved records.
6. Run cross-family root-key retirement inspection. Both workload and verifier envelope counts for the retiring ID must be exactly zero; query failure or invalid counts block retirement.
7. Because a zero-reference count is only a database condition, confirm writer drain and rollout convergence again, then repeat the cross-family count.
8. Obtain explicit owner/security approval before disabling or destroying the old key.
9. Retain sanitized evidence of the rotation, rewrap counts, runtime verification, approvals, and provider key state.

Never infer retirement eligibility from a partial family count, stale inventory, or an inspection performed before writer drain. Do not destroy a key based solely on `eligibleForRetirement=true`.

## 6. Emergency response

For suspected root-key compromise:

- Stop new writes using the affected key by activating a replacement key and deploying the approved server configuration.
- Preserve audit evidence and restrict access to the affected key; do not delete it until incident response determines whether forensic or recovery needs require retention.
- Assess affected envelope references from both workload and verifier tables.
- Rotate or revoke affected credentials using the approved credential lifecycle and quarantine mechanisms.
- Rewrap unaffected envelopes only after confirming the new key and runtime configuration.
- Record the incident, key IDs, affected reference counts, credential actions, reviewer approvals, and final provider state without recording key material.
- Treat any inability to determine affected references, restore key custody, or revoke affected credentials as an unresolved security incident.

## 7. Release gate and evidence checklist

Production envelope storage remains blocked until all are true:

- [ ] Provider and account capabilities have been checked against current documentation.
- [ ] A non-production backup and restore drill has passed for both workload and verifier envelopes.
- [ ] Two-person review of custody and recovery access has been completed.
- [ ] Runtime Worker binding has been verified without logging key material.
- [ ] D1 backup and root-key backup recovery have been tested as one coordinated recovery scenario.
- [ ] Rotation and writer-drain procedure has been rehearsed.
- [ ] Root-key compromise response has an assigned owner and tested credential revocation path.
- [ ] Exact code/test commit has passed CI and security review.
- [ ] Explicit owner approval has been recorded before production binding, migration, or deployment.

## 8. Current implementation evidence and open gaps

Implemented in repository code:

- AES-256-GCM envelope encryption with per-credential DEKs and authenticated identity binding.
- Server-only, per-invocation root-key binding resolution.
- Bounded workload and verifier DEK rewrap.
- Cross-family reference-count inspection with fail-closed query behavior.
- Regression coverage proving a later-row rewrap insert failure rolls back earlier replacements in the same batch.
- Retirement contract clarifies that zero references are necessary but not sufficient; old writers must be drained and counts rechecked.

Not yet demonstrated:

- Provider-specific secure backup/export and restore.
- Actual non-production Worker binding recovery drill.
- Coordinated D1 + root-key backup restore.
- Production custody, access approvals, and recovery SLA.
- Production binding, migration, key rotation, retirement, or deployment.

No production secret, account resource, or provider integration is created by this runbook.
