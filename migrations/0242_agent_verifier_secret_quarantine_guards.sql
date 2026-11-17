-- Retain verifier secret cleanup history and prevent SQLite REPLACE from resetting it.
CREATE TRIGGER trg_agent_verifier_secret_quarantine_identity_immutable
BEFORE UPDATE OF credential_reference,verifier_id,verifier_version,credential_version,reason_code,first_failure_epoch_seconds
ON agent_verifier_secret_quarantine
BEGIN
  SELECT RAISE(ABORT,'verifier secret quarantine identity is immutable');
END;

CREATE TRIGGER trg_agent_verifier_secret_quarantine_no_regression
BEFORE UPDATE ON agent_verifier_secret_quarantine
WHEN (OLD.status='recovered' AND NEW.status<>'recovered')
  OR NEW.cleanup_attempts<OLD.cleanup_attempts
  OR NEW.last_failure_epoch_seconds<OLD.last_failure_epoch_seconds
  OR (OLD.recovered_at_epoch_seconds IS NOT NULL AND NEW.recovered_at_epoch_seconds<>OLD.recovered_at_epoch_seconds)
BEGIN
  SELECT RAISE(ABORT,'verifier secret quarantine cannot regress');
END;

CREATE TRIGGER trg_agent_verifier_secret_quarantine_no_delete
BEFORE DELETE ON agent_verifier_secret_quarantine
BEGIN
  SELECT RAISE(ABORT,'verifier secret quarantine history is retained');
END;

CREATE TRIGGER trg_agent_verifier_secret_quarantine_no_replace
BEFORE INSERT ON agent_verifier_secret_quarantine
WHEN EXISTS (
  SELECT 1 FROM agent_verifier_secret_quarantine
  WHERE credential_reference=NEW.credential_reference
)
BEGIN
  SELECT RAISE(ABORT,'verifier secret quarantine history cannot be replaced');
END;
