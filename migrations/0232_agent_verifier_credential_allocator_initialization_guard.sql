-- A new verifier allocator must begin immediately after its persisted credential history.
-- Historical allocators are populated by migration 0228 before this guard is installed.
CREATE TRIGGER trg_agent_verifier_credential_version_allocator_initialization_guard
BEFORE INSERT ON agent_verifier_credential_version_allocators
WHEN NEW.last_version<>COALESCE((
  SELECT MAX(credential_version)+1
  FROM agent_verifier_credentials
  WHERE verifier_id=NEW.verifier_id
    AND verifier_version=NEW.verifier_version
),1)
BEGIN
  SELECT RAISE(ABORT,'verifier credential allocator must continue the credential history');
END;
