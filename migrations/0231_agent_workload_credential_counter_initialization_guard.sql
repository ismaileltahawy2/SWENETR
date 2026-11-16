-- Initial workload credential counters must continue the agent's existing credential history.
-- Migration 0223 backfills legacy agents before this guard is installed.
CREATE TRIGGER trg_agent_workload_credential_version_counter_initialization_guard
BEFORE INSERT ON agent_workload_credential_version_counters
WHEN NEW.next_version<>COALESCE((
  SELECT MAX(credential_version)+1
  FROM agent_workload_identities
  WHERE agent_id=NEW.agent_id
),2)
BEGIN
  SELECT RAISE(ABORT,'credential version counter must continue the agent credential history');
END;
