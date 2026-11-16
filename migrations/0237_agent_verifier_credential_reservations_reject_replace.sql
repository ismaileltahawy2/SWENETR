-- REPLACE conflict handling can delete and reinsert a row without running
-- ordinary DELETE triggers when SQLite recursive_triggers is disabled.
-- Reject duplicate reservation keys before conflict resolution instead.
CREATE TRIGGER trg_agent_verifier_credential_version_reservations_no_replace
BEFORE INSERT ON agent_verifier_credential_version_reservations
WHEN EXISTS (
  SELECT 1
  FROM agent_verifier_credential_version_reservations existing
  WHERE existing.verifier_id=NEW.verifier_id
    AND existing.verifier_version=NEW.verifier_version
    AND existing.credential_version=NEW.credential_version
)
BEGIN
  SELECT RAISE(ABORT,'verifier credential version reservations are immutable');
END;
