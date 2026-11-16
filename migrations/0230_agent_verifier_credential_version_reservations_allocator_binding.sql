-- A reservation is evidence of one allocator-issued version, never a caller-created capability.
CREATE TRIGGER trg_agent_verifier_credential_version_reservations_require_allocator
BEFORE INSERT ON agent_verifier_credential_version_reservations
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_verifier_credential_version_allocators allocator
  WHERE allocator.verifier_id=NEW.verifier_id
    AND allocator.verifier_version=NEW.verifier_version
    AND allocator.last_version=NEW.credential_version
)
BEGIN
  SELECT RAISE(ABORT,'verifier credential version reservation must match the current allocator');
END;

-- The allocator may advance, but it must never move backwards.
CREATE TRIGGER trg_agent_verifier_credential_version_allocators_no_decrease
BEFORE UPDATE OF last_version ON agent_verifier_credential_version_allocators
WHEN NEW.last_version<OLD.last_version
BEGIN
  SELECT RAISE(ABORT,'verifier credential version allocator cannot decrease');
END;
