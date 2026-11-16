-- Per-workload authenticated ciphertext envelopes; plaintext secrets and DEKs are never stored here.
CREATE TABLE IF NOT EXISTS agent_workload_secret_envelopes (
  credential_reference TEXT PRIMARY KEY,
  credential_version INTEGER NOT NULL CHECK (credential_version >= 1),
  schema_version INTEGER NOT NULL CHECK (schema_version = 1),
  algorithm TEXT NOT NULL CHECK (algorithm = 'AES-256-GCM'),
  root_key_id TEXT NOT NULL CHECK (length(root_key_id) BETWEEN 1 AND 120),
  wrapped_dek_nonce BLOB NOT NULL CHECK (length(wrapped_dek_nonce) = 12),
  wrapped_dek_ciphertext BLOB NOT NULL CHECK (length(wrapped_dek_ciphertext) >= 48),
  secret_nonce BLOB NOT NULL CHECK (length(secret_nonce) = 12),
  secret_ciphertext BLOB NOT NULL CHECK (length(secret_ciphertext) >= 16),
  created_at_epoch_seconds INTEGER NOT NULL CHECK (created_at_epoch_seconds >= 0),
  workload_id TEXT NOT NULL CHECK (length(workload_id) BETWEEN 1 AND 160),
  agent_id TEXT NOT NULL CHECK (length(agent_id) BETWEEN 1 AND 160)
);

CREATE TRIGGER IF NOT EXISTS agent_workload_secret_envelopes_no_update
BEFORE UPDATE ON agent_workload_secret_envelopes
BEGIN
  SELECT RAISE(ABORT, 'workload secret envelopes are immutable');
END;

CREATE INDEX IF NOT EXISTS idx_agent_workload_secret_envelopes_root_key
  ON agent_workload_secret_envelopes(root_key_id);
