-- The allocator's verifier identity is part of the reservation namespace.
-- Re-keying it would detach durable reservations from the counter that issued them.
CREATE TRIGGER trg_agent_verifier_credential_version_allocator_identity_immutable
BEFORE UPDATE OF verifier_id,verifier_version ON agent_verifier_credential_version_allocators
WHEN NEW.verifier_id IS NOT OLD.verifier_id
  OR NEW.verifier_version IS NOT OLD.verifier_version
BEGIN
  SELECT RAISE(ABORT,'verifier credential allocator identity is immutable');
END;
