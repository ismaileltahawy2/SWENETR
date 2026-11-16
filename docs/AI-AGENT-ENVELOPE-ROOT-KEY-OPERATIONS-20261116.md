# SWENETR Agent Envelope Root-Key Operations Runbook
Date: 2026-11-16
Status: operational design only — not executed against production

## 1. Security invariants

- D1 stores encrypted secret envelopes, wrapped per-credential DEKs, nonces, key IDs and non-secret identity metadata only.
- Root key material must never enter D1, source control, request payloads, browser state, logs, audit details, support tickets or ordinary application exports.
- Root keys are 32 cryptographically random bytes (AES-256); each active root key has a stable non-secret key ID.
- Revocation must remain possible without root-key availability. The deletion-only D1 adapter is intentionally separate from decryption.
- Do not disable or delete an old root key until every envelope that references it has been rewrapped and independently verified.

## 2. Runtime configuration contract

The current server-side factory reads these Worker runtime properties:

- `SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID` — active, non-secret key identifier.
- `SWENETR_AGENT_ENVELOPE_ROOT_KEY_BASE64URL` — active 256-bit root key, secret material.
- `SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS_JSON` — JSON map of retiring key IDs to their base64url root-key values; secret material.

Before production configuration, verify that the selected Cloudflare Secrets Store binding exposes values in a form that can be mapped safely to this exact runtime interface. A Secrets Store object/binding must not be assumed to behave like an ordinary Worker environment string. No production binding or secret has been created by this work.

## 3. Initial provisioning gate

1. Confirm the target Cloudflare account, Worker, D1 database and deployment environment with the project owner.
2. Generate a fresh 32-byte root key using a cryptographically secure generator in a controlled operator environment. Encode as unpadded base64url; never paste the key into ChatGPT, GitHub, CI variables visible to build logs, issue trackers or source files.
3. Create a unique key ID (for example, a date-stamped opaque identifier) and store the key only in the approved Cloudflare secret facility.
4. Create a separately protected offline recovery copy in the organization-approved secrets vault. Access must be limited and audited; do not keep the only copy on the operator's workstation.
5. Map the secret facility to the runtime contract above, deploy only to a non-production environment first, and confirm that key parsing, encrypt/decrypt round trips, verifier authentication and key-independent revocation work.
6. Apply D1 migrations in order: `0225_agent_verifier_secret_envelopes.sql`, `0226_agent_verifier_secret_quarantine.sql`, `0227_agent_verifier_credential_version_allocator.sql`, then `0228_agent_verifier_credential_version_reservations.sql`.
7. Confirm migration history and schema state before any credential provisioning. Production rollout requires a separate explicit owner approval.

## 4. Rotation procedure

1. Generate and escrow a new 32-byte root key; assign a new key ID.
2. Configure the new key as active and provide the previous key map containing every key ID still referenced by D1 envelopes.
3. Deploy the new configuration to a controlled environment.
4. Run bounded `rewrapBatch(limit)` operations repeatedly. Each operation must use fresh wrapping nonces, update only wrapped DEKs/key IDs, and leave secret ciphertext unchanged.
5. After each batch, record only non-secret counts and key IDs in the change record.
6. Verify the remaining count is zero and independently query that no workload or verifier envelope row references any retiring key ID.
7. Validate successful read-back using the new active key, then remove the retired key from the runtime previous-key map.
8. Retain the offline escrow copy according to the approved key-retention policy. Never delete the only recovery copy merely because rewrapping completed.

## 5. Key loss or suspected compromise

- If the active key is unavailable, restore the exact key material from the protected escrow under the same key ID. Do not generate a replacement and relabel it as the old key.
- If exact restoration is impossible, ciphertext wrapped by that key is not recoverable by design. Revoke affected credentials, retain audit evidence, delete unrecoverable envelopes through the key-independent deletion adapter, and provision replacement credentials only after the owner approves the recovery plan.
- If compromise is suspected, treat the key as compromised: restrict access, rotate to a new key, rewrap only when integrity and compromise scope are understood, revoke credentials whose secret confidentiality may have been exposed, and preserve the incident evidence.
- Do not attempt SQL edits to ciphertext, wrapped DEKs, AAD metadata, credential status or quarantine status as a recovery shortcut.

## 6. Quarantine operations

- Pending quarantine rows contain only a credential reference, verifier identity/version, reason and retry timestamps/counts.
- The owner-only retry endpoint uses a key-independent delete adapter. A successful delete is followed by an atomic status transition and audit event.
- If deletion cannot be confirmed, leave the row pending and retry after the underlying secret-store outage is resolved. Never mark a row recovered manually.
- Production monitoring must alert on any pending row and on increasing retry counts. A scheduled bounded sweep is a future feature; this runbook does not claim one is deployed.

## 7. Rollback and release controls

- Treat these migrations as forward-only. Do not drop envelope, allocator, reservation, credential, audit or quarantine records as a rollback.
- If an application release must be rolled back, retain the database schema and restore a compatible application version that understands the active envelope format and key IDs.
- Do not issue live verifier credentials, apply production migrations, configure production keys or deploy publicly until the owner explicitly approves each production change.
- Record the release commit, migration checksums, non-secret key IDs, verification results and operator approval in the change record. Never record key values, bearer tokens or plaintext secrets.
