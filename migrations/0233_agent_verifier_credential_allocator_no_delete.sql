-- Keep the allocator row permanently: deleting it could recycle a version
-- that was reserved but whose credential provisioning later failed.
CREATE TRIGGER trg_agent_verifier_credential_version_allocator_no_delete
BEFORE DELETE ON agent_verifier_credential_version_allocators
BEGIN
  SELECT RAISE(ABORT,'verifier credential version allocators are retained');
END;
