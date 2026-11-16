-- Encrypted-at-rest envelopes for independent verifier credential secrets.
-- Identity tuple is authenticated as AES-GCM AAD; plaintext never enters D1.
CREATE TABLE agent_verifier_secret_envelopes (
  credential_reference TEXT PRIMARY KEY CHECK(length(credential_reference)>0 AND length(credential_reference)<=300),
  credential_version INTEGER NOT NULL CHECK(credential_version>=1),
  schema_version INTEGER NOT NULL CHECK(schema_version=1),
  algorithm TEXT NOT NULL CHECK(algorithm='AES-256-GCM'),
  root_key_id TEXT NOT NULL CHECK(length(root_key_id)>0 AND length(root_key_id)<=120),
  wrapped_dek_nonce BLOB NOT NULL CHECK(length(wrapped_dek_nonce)=12),
  wrapped_dek_ciphertext BLOB NOT NULL CHECK(length(wrapped_dek_ciphertext)>=48),
  secret_nonce BLOB NOT NULL CHECK(length(secret_nonce)=12),
  secret_ciphertext BLOB NOT NULL CHECK(length(secret_ciphertext)>=48),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  verifier_id TEXT NOT NULL CHECK(length(verifier_id)>0 AND length(verifier_id)<=160),
  verifier_version TEXT NOT NULL CHECK(length(verifier_version)>0 AND length(verifier_version)<=80),
  verifier_grant_id TEXT NOT NULL CHECK(length(verifier_grant_id)>0 AND length(verifier_grant_id)<=160),
  attempt_id TEXT NOT NULL CHECK(length(attempt_id)>0 AND length(attempt_id)<=160),
  effect_id TEXT NOT NULL CHECK(length(effect_id)>0 AND length(effect_id)<=160),
  UNIQUE(verifier_id,verifier_version,credential_version)
);

CREATE INDEX idx_agent_verifier_secret_envelopes_root_key
  ON agent_verifier_secret_envelopes(root_key_id,created_at_epoch_seconds);

CREATE TRIGGER trg_agent_verifier_secret_envelope_no_update
BEFORE UPDATE ON agent_verifier_secret_envelopes
BEGIN
  SELECT RAISE(ABORT,'verifier secret envelopes are immutable; replace through authenticated rotation');
END;
