# SWENETR Agent Envelope Root-Key Operations Runbook
Date: 2026-11-16
Status: operational design only — no production binding, secret, migration or deployment has been created.

## 1. Security invariants

- D1 stores encrypted secret envelopes, wrapped per-credential DEKs, nonces, key IDs and non-secret identity metadata only.
- Root key material must never enter D1, source control, request payloads, browser state, logs, audit details, support tickets or ordinary application exports.
- Root keys are 32 cryptographically random bytes (AES-256); each active root key has a stable non-secret key ID.
- Revocation must remain possible without root-key availability. The deletion-only D1 adapter is intentionally separate from decryption.
- Do not disable or delete an old root key until every envelope that references it has been rewrapped and independently verified.

## 2. Verified Cloudflare Secrets Store integration contract

The Cloudflare Workers integration documentation (last updated 2026-10-12) confirms that a Secrets Store binding is not an ordinary string environment variable. It is an asynchronous binding object; application code retrieves the value with `await env.<BINDING>.get()`.

The application-level integration now uses asynchronous factories and runtime accessors. Do not pass a binding object into `readAgentEnvelopeKeySource` as though it were a string, and do not call `.get()` at module initialization.

Runtime mapping:

- `SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID` — ordinary non-secret Worker variable.
- `SWENETR_AGENT_ENVELOPE_ROOT_KEY` — Secrets Store binding object; resolve with `await binding.get()`.
- `SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS` — optional Secrets Store binding object containing the JSON map of retiring key IDs to base64url key values; resolve with `await binding.get()`.
- Keep resolved root-key strings in request-scoped local variables only. Do not cache resolved values in module/global scope.
- The active and retiring keys must use canonical unpadded base64url encoding of exactly 32 cryptographically random bytes. Invalid alphabet, wrong length, non-canonical encoding and duplicate key IDs fail closed.
- Preserve the deletion-only revocation adapter so cleanup remains possible without reading any key.
- Declare each Secrets Store binding in Wrangler using `[[secrets_store_secrets]]` with `binding`, `store_id`, and `secret_name`; the secret must include the `workers` scope. The binding `get()` call is asynchronous.
- Local development cannot read production secrets. Use separately created local Secrets Store secrets without `--remote`; never copy production key values into local files or test fixtures.

This contract is grounded in the official Cloudflare documentation:
- Workers integration: https://developers.cloudflare.com/secrets-store/integrations/workers/
- Worker secrets and environment access: https://developers.cloudflare.com/workers/configuration/secrets/
- Bindings runtime: https://developers.cloudflare.com/workers/runtime-apis/bindings/

## 3. Current repository integration state

- `AgentEnvelopeSecretBinding.get(): Promise<string>` is the narrow runtime interface.
- `readAgentEnvelopeKeySource`, `createAgentWorkloadSecretEnvelopeStore`, and `createAgentVerifierSecretEnvelopeStore` are asynchronous and fail closed on missing bindings, lookup failures, malformed retiring-key JSON, and invalid values.
- Runtime accessors are asynchronous. The owner verifier-issuance API awaits store construction after same-origin and owner authorization.
- Resolved values are obtained per invocation; there is no module/global cache of key material.
- Tests cover missing configuration, rejected lookup, malformed/oversized retiring-key JSON, active/retiring key use, fresh binding reads, malformed key encodings and duplicate IDs.
- Rotation regression coverage includes bounded batch limits, unavailable retiring-key fail-closed behavior, preservation of envelopes on failure, and a concurrent deletion race proving that rewrap does not resurrect a deleted workload or verifier envelope.

Deployment remains blocked by infrastructure configuration, not by the application-level resolver. The repository's `app.manifest.json` currently declares D1 only. The checked-in `wrangler.jsonc` explicitly says it is a local build/dev placeholder and that deploy CI generates an authoritative configuration from marketplace metadata, ignoring this file. No Secrets Store binding, account store ID, or secret name has been provisioned or declared in that authoritative deployment path. Do not add a guessed store ID or modify production deployment metadata without the actual platform configuration and owner approval.

Before deployment, the platform/deploy configuration must explicitly inject:
- `SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID` as a non-secret Worker variable.
- `SWENETR_AGENT_ENVELOPE_ROOT_KEY` as a Secrets Store binding.
- Optionally, `SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS` as a separate Secrets Store binding for rotation.

The application-level async resolver is implemented; binding declaration, account secret provisioning, non-production end-to-end verification, and production rollout are not yet implemented or tested.

## 4. Initial provisioning gate

1. Confirm the target Cloudflare account, Worker, D1 database and deployment environment with the project owner.
2. Generate a fresh 32-byte root key using a cryptographically secure generator in a controlled operator environment. Encode as unpadded base64url; never paste the key into ChatGPT, GitHub, CI variables visible to build logs, issue trackers or source files.
3. Create a unique key ID and store the key only in the approved Cloudflare Secrets Store. Create a separately protected offline recovery copy in the organization-approved secrets vault.
4. Bind the active root secret and, if needed, the retiring-key JSON secret to the Worker. Do not put secret values in Wrangler configuration; only binding names, store ID and secret names belong there.
5. Deploy only to a non-production environment first. Confirm key parsing, encrypt/decrypt round trips, verifier authentication and key-independent revocation.
6. Apply D1 migrations in order: `0225_agent_verifier_secret_envelopes.sql`, `0226_agent_verifier_secret_quarantine.sql`, `0227_agent_verifier_credential_version_allocator.sql`, then `0228_agent_verifier_credential_version_reservations.sql`.
7. Confirm migration history and schema state before any credential provisioning. Production rollout requires separate explicit owner approval.

## 5. Rotation procedure

1. Generate and escrow a new 32-byte root key; assign a new key ID.
2. Configure the new key as active and provide the previous-key map containing every key ID still referenced by D1 envelopes.
3. Deploy the new configuration to a controlled environment.
4. Run bounded `rewrapBatch(limit)` operations repeatedly. Each operation must use fresh wrapping nonces, update only wrapped DEKs/key IDs, and leave secret ciphertext unchanged.
5. Record only non-secret counts and key IDs in the change record.
6. Verify the remaining count is zero and independently query that no envelope row references any retiring key ID.
7. Validate successful read-back using the new active key, then remove the retired key from the runtime previous-key map.
8. Retain the offline escrow copy according to the approved key-retention policy.

## 5A. Verifier rewrap deletion-race regression — 2026-11-16

- Added a verifier-specific regression for the interval between selecting an old-key envelope and committing its rewrap batch.
- The test deletes the selected verifier envelope immediately before the batch executes and verifies that the conditional delete/insert sequence reports `migrated: 0`, `remaining: 0`, and does not recreate the deleted row.
- This complements the existing workload-envelope deletion-race regression; both secret-envelope families now have direct coverage for this non-resurrection invariant.
- Test commit `f6ec2812e26906c7204cb78383cb57e3b6d7d65b` passed CircleCI verify.

## 6. Key loss or suspected compromise

- If the active key is unavailable, restore the exact key material from protected escrow under the same key ID. Do not generate a replacement and relabel it as the old key.
- If exact restoration is impossible, revoke affected credentials, retain audit evidence, delete unrecoverable envelopes through the key-independent deletion adapter, and provision replacements only after owner approval.
- If compromise is suspected, restrict access, rotate to a new key, assess integrity and scope, revoke credentials whose confidentiality may have been exposed, and preserve incident evidence.
- Never edit ciphertext, wrapped DEKs, AAD metadata, credential status or quarantine status directly with SQL.

## 7. Quarantine operations

- Pending quarantine rows contain only a credential reference, verifier identity/version, reason and retry timestamps/counts.
- The owner-only retry endpoint uses a key-independent delete adapter. A successful delete is followed by a status transition and audit event.
- If deletion cannot be confirmed, leave the row pending. Never mark a row recovered manually.
- Production monitoring must alert on pending rows and increasing retry counts. A scheduled bounded sweep is not deployed by this runbook.

## 8. Rollback and release controls

- Treat these migrations as forward-only. Do not drop envelope, allocator, reservation, credential, audit or quarantine records as rollback.
- If an application release must be rolled back, retain the database schema and restore a compatible application version that understands the active envelope format and key IDs.
- Do not issue live verifier credentials, apply production migrations, configure production keys or deploy publicly until the owner explicitly approves each production change.
- Record release commit, migration checksums, non-secret key IDs, verification results and operator approval. Never record key values, bearer tokens or plaintext secrets.

## 5B. Read-only retirement verification queries

Run these queries against the target D1 database after the final rewrap batch and before removing any retiring key from the runtime key map. They are read-only and intentionally inspect both envelope families; a zero result from only one table is not sufficient.

```sql
-- Workload envelopes, grouped by root key ID.
SELECT root_key_id, COUNT(*) AS envelope_count
FROM agent_workload_secret_envelopes
GROUP BY root_key_id
ORDER BY root_key_id;

-- Verifier envelopes, grouped by root key ID.
SELECT root_key_id, COUNT(*) AS envelope_count
FROM agent_verifier_secret_envelopes
GROUP BY root_key_id
ORDER BY root_key_id;
```

For a specific retiring key ID, independently run the exact-count checks below (bind the key ID as a parameter; do not interpolate untrusted text):

```sql
SELECT COUNT(*) AS remaining_workload_envelopes
FROM agent_workload_secret_envelopes
WHERE root_key_id = ?;

SELECT COUNT(*) AS remaining_verifier_envelopes
FROM agent_verifier_secret_envelopes
WHERE root_key_id = ?;
```

Retirement is permitted only when **both** counts are exactly zero for **every** retiring key ID, the active-key read-back checks succeed, and the operator records the database/environment identity and non-secret key ID. If either query fails, returns an unexpected result, or cannot be run against the intended database, treat retirement as blocked. Do not infer completion from `rewrapBatch().remaining` alone: that value is scoped to one store/table and is not an independent cross-family verification. These queries do not remove keys, modify rows, or authorize production changes.


## 5C. Application-level read-only retirement inspection

- Added `inspectAgentEnvelopeRootKeyRetirement(db, retiringRootKeyIds)` in `src/lib/agents/inspect-agent-envelope-root-key-retirement.server.ts`.
- The helper checks both workload and verifier envelope tables for every supplied key ID and returns separate counts plus a derived eligibility boolean.
- It rejects empty, duplicate, malformed, or excessive key-ID lists; invalid count responses and any D1 query failure throw, so callers cannot interpret an incomplete inspection as eligible.
- The helper is read-only: it does not rewrap, delete, retire, or mutate credentials, keys, or database rows.
- Automated regression coverage includes zero references, workload-only references, verifier-only references, references in both families, multiple key IDs, query failure, and invalid inputs.
- The helper is wired to the owner-only inspection API and Agents owner console (sections 5D–5E). It is not wired to a scheduled job or deployment workflow. It does not replace the independent active-key read-back requirement in section 5.


## 5D. Owner-console inspection surface

- Added an owner-authenticated, read-only server function, `inspectAgentEnvelopeRootKeyRetirementStatus`, with a bounded input of 1–20 unique key IDs.
- Added a read-only section to the Agents owner console. It displays separate workload and verifier envelope counts and blocks any interpretation of a partial/failed query as eligible.
- The endpoint derives owner identity from the live session and protected owner binding. No key material is accepted or returned.
- The result is advisory only: zero references in both tables is necessary but not sufficient. Active-key read-back and independent environment/database identity checks remain mandatory.
- No retirement, deletion, rewrap, key configuration, production access, or deployment action is exposed by this surface.

- Additional fail-closed guard: the owner endpoint accepts only IDs present in the configured retiring-key Secrets Store map. An arbitrary or active key ID cannot be presented as an empty/eligible retiring key. The resolver returns identifiers only; it does not return key values to the API or browser.
- The identifier resolver also rejects the currently active root-key ID if it is mistakenly duplicated in the retiring-key map; the active key cannot be presented as a retirement candidate.

## 5E. Configured retiring-key inventory

- Added `listConfiguredAgentEnvelopeRetiringRootKeyIds`, an owner-authenticated, no-store API that returns only the non-secret IDs parsed from the configured retiring-key Secrets Store binding.
- The owner console can load this list directly, avoiding manual transcription of key IDs before inspection.
- Missing configuration returns an empty list; binding lookup or parsing failures fail closed. The endpoint never returns key values.
- Automated contract coverage verifies owner authorization, no-store headers, the identifier-only resolver and the UI entry point.

- The owner inventory API separately reports whether the active key ID and retiring-key map bindings are configured. A missing retiring-key binding is not presented as an empty, successfully inspected map; the UI explicitly marks it as unconfigured and blocks interpretation of an empty list as proof that no retiring keys exist.

- Cross-family regression coverage now exercises the complete retirement gate: workload and verifier envelopes are both created under an old key; rewrapping only workload envelopes leaves the old key ineligible because verifier references remain; after verifier rewrap, both counts reach zero and both credentials still decrypt under the new active key. The same test suite separately proves that a verifier envelope deleted between selection and the rewrap batch is not recreated.

- The owner-console cross-family count is a point-in-time, read-only observation, not a transactional lock against concurrent envelope writes. Counts may change immediately after inspection; the operator must repeat the independent checks against the intended database/environment immediately before any separately approved retirement action.

- Both workload and verifier rewrap implementations now fail closed if the D1 selection result omits its result array or the post-batch remaining count is missing, negative, or not a safe integer. This prevents malformed D1 responses from being normalized into a false zero-remaining result. Regression coverage checks malformed selection responses for both envelope families.
- Additional regression coverage now verifies that invalid post-rewrap remaining counts are rejected for both workload and verifier stores; a malformed count cannot be reported as successful completion.
- Retirement inspection tests also cover missing, negative, non-finite, and unsafe integer counts in either envelope family; all such responses fail closed rather than producing an eligible result.
- Rewrap now validates that D1 batch returns exactly one result for every submitted statement and that each delete/insert pair reports an explicit, safe 0-or-1 change count. Missing, truncated, extra, or malformed batch results fail closed for both workload and verifier envelopes. Regression coverage exercises incomplete batch result arrays in both stores.
- Additional tests reject batch responses whose statement count is correct but whose result metadata omits explicit change counts; both envelope families must provide complete per-statement evidence before rewrap can be reported as complete.
- Rewrap no longer treats an empty selection page as proof that no legacy envelopes remain. Both stores now perform the independent remaining-reference count even when the selected result set is empty; the batch call is skipped only when there are no statements. Regression coverage simulates an empty selection while legacy rows still exist and expects a nonzero remaining count for each envelope family.
- The retirement inspector now reads workload and verifier reference counts for each retiring key through one SQL statement with two scalar subqueries. This avoids comparing two separately timed reads across the envelope tables; the inspection remains point-in-time and does not prevent new writes after the statement completes.
- The owner inspection API now resolves and validates the active root-key Secrets Store value (including canonical key decoding through the verifier envelope-store constructor) before returning retirement eligibility. The inventory separately reports whether the active-key binding object exists; an active key ID alone is not treated as proof that the active key can be read.
- The owner inventory endpoint performs the same active-key readback validation before listing retiring IDs. A configured binding object with an unreadable or malformed active key is not shown as a successful inventory load.
