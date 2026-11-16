-- Workload credential counters must never be reset through INSERT OR REPLACE.
-- Provisioning uses update-first allocation; a plain insert is only for first creation.
CREATE TRIGGER trg_agent_workload_credential_version_counter_no_replace
BEFORE INSERT ON agent_workload_credential_version_counters
WHEN EXISTS (
  SELECT 1
  FROM agent_workload_credential_version_counters existing
  WHERE existing.agent_id=NEW.agent_id
)
BEGIN
  SELECT RAISE(ABORT,'credential version counters are retained');
END;
