-- Verifier allocator rows are durable monotonic state and cannot be reset by REPLACE.
-- The issuer uses update-first allocation; INSERT is reserved for first creation.
CREATE TRIGGER trg_agent_verifier_credential_version_allocator_no_replace
BEFORE INSERT ON agent_verifier_credential_version_allocators
WHEN EXISTS (
  SELECT 1
  FROM agent_verifier_credential_version_allocators existing
  WHERE existing.verifier_id=NEW.verifier_id
    AND existing.verifier_version=NEW.verifier_version
)
BEGIN
  SELECT RAISE(ABORT,'verifier credential allocators are retained');
END;
