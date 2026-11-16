-- SQLite executes BEFORE INSERT triggers for INSERT ... ON CONFLICT statements too.
-- Provisioning deliberately proposes next_version=2 on every upsert; only validate
-- initialization when no counter row exists. Existing rows are protected by the
-- exact-one-step UPDATE guard installed in 0223.
DROP TRIGGER IF EXISTS trg_agent_workload_credential_version_counter_initialization_guard;

CREATE TRIGGER trg_agent_workload_credential_version_counter_initialization_guard
BEFORE INSERT ON agent_workload_credential_version_counters
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_workload_credential_version_counters existing
  WHERE existing.agent_id=NEW.agent_id
)
AND NEW.next_version<>COALESCE((
  SELECT MAX(credential_version)+1
  FROM agent_workload_identities
  WHERE agent_id=NEW.agent_id
),2)
BEGIN
  SELECT RAISE(ABORT,'credential version counter must continue the agent credential history');
END;
