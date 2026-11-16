-- Durable quarantine for verifier secret cleanup failures.
-- Stores references and recovery metadata only; never stores bearer or secret bytes.
CREATE TABLE agent_verifier_secret_quarantine (
  credential_reference TEXT PRIMARY KEY CHECK(length(credential_reference)>0 AND length(credential_reference)<=300),
  verifier_id TEXT NOT NULL CHECK(length(verifier_id)>0 AND length(verifier_id)<=160),
  verifier_version TEXT NOT NULL CHECK(length(verifier_version)>0 AND length(verifier_version)<=80),
  credential_version INTEGER NOT NULL CHECK(credential_version>=1),
  reason_code TEXT NOT NULL CHECK(reason_code IN ('provision_cleanup_failed','revocation_cleanup_failed')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','recovered')),
  cleanup_attempts INTEGER NOT NULL DEFAULT 1 CHECK(cleanup_attempts>=1),
  first_failure_epoch_seconds INTEGER NOT NULL CHECK(first_failure_epoch_seconds>=0),
  last_failure_epoch_seconds INTEGER NOT NULL CHECK(last_failure_epoch_seconds>=first_failure_epoch_seconds),
  recovered_at_epoch_seconds INTEGER,
  last_error_code TEXT NOT NULL CHECK(length(last_error_code)>0 AND length(last_error_code)<=120),
  CHECK((status='pending' AND recovered_at_epoch_seconds IS NULL)
     OR (status='recovered' AND recovered_at_epoch_seconds IS NOT NULL))
);

CREATE INDEX idx_agent_verifier_secret_quarantine_pending
  ON agent_verifier_secret_quarantine(status,last_failure_epoch_seconds);
