-- Each successful allocator mutation reserves exactly one next version.
-- Failed provisioning can leave gaps across attempts, but one mutation cannot skip versions.
CREATE TRIGGER trg_agent_verifier_credential_version_allocator_single_step
BEFORE UPDATE OF last_version ON agent_verifier_credential_version_allocators
WHEN NEW.last_version<>OLD.last_version+1
BEGIN
  SELECT RAISE(ABORT,'verifier credential allocator must advance exactly one version');
END;
