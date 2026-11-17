-- Short-lived database leases prevent concurrent workers from deleting the same
-- quarantined secret and racing recovery/audit transitions. A crashed worker's
-- lease expires automatically; only its lease token may release it.
CREATE TABLE agent_secret_quarantine_cleanup_leases (
  secret_kind TEXT NOT NULL CHECK(secret_kind IN ('workload','verifier')),
  credential_reference TEXT NOT NULL CHECK(length(credential_reference)>0 AND length(credential_reference)<=300),
  lease_token TEXT NOT NULL CHECK(length(lease_token)>=16 AND length(lease_token)<=160),
  lease_expires_at_epoch_seconds INTEGER NOT NULL CHECK(lease_expires_at_epoch_seconds>=0),
  claimed_at_epoch_seconds INTEGER NOT NULL CHECK(claimed_at_epoch_seconds>=0),
  PRIMARY KEY(secret_kind,credential_reference)
);

CREATE INDEX idx_agent_secret_quarantine_cleanup_leases_expiry
  ON agent_secret_quarantine_cleanup_leases(lease_expires_at_epoch_seconds);
