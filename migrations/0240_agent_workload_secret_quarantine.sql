-- Durable quarantine for workload secret cleanup failures.
-- Stores identity references and retry metadata only; no bearer or secret bytes.
CREATE TABLE agent_workload_secret_quarantine (
  credential_reference TEXT PRIMARY KEY CHECK(length(credential_reference)>0 AND length(credential_reference)<=300),
  workload_id TEXT NOT NULL CHECK(length(workload_id)>0 AND length(workload_id)<=160),
  agent_id TEXT NOT NULL CHECK(length(agent_id)>0 AND length(agent_id)<=160),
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

CREATE INDEX idx_agent_workload_secret_quarantine_pending
  ON agent_workload_secret_quarantine(status,last_failure_epoch_seconds);

CREATE TRIGGER trg_agent_workload_secret_quarantine_identity_immutable
BEFORE UPDATE OF credential_reference,workload_id,agent_id,credential_version,reason_code,first_failure_epoch_seconds
ON agent_workload_secret_quarantine
BEGIN
  SELECT RAISE(ABORT,'workload secret quarantine identity is immutable');
END;

CREATE TRIGGER trg_agent_workload_secret_quarantine_no_regression
BEFORE UPDATE ON agent_workload_secret_quarantine
WHEN OLD.status='recovered' AND NEW.status<>'recovered'
  OR NEW.cleanup_attempts<OLD.cleanup_attempts
  OR NEW.last_failure_epoch_seconds<OLD.last_failure_epoch_seconds
  OR (OLD.recovered_at_epoch_seconds IS NOT NULL AND NEW.recovered_at_epoch_seconds<>OLD.recovered_at_epoch_seconds)
BEGIN
  SELECT RAISE(ABORT,'workload secret quarantine cannot regress');
END;

CREATE TRIGGER trg_agent_workload_secret_quarantine_no_delete
BEFORE DELETE ON agent_workload_secret_quarantine
BEGIN
  SELECT RAISE(ABORT,'workload secret quarantine history is retained');
END;
