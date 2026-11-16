-- Agent workload credential version allocator.
-- Reservations are atomic and monotonic; failed provisioning may consume a version,
-- but concurrent issuers cannot allocate the same version.
CREATE TABLE agent_workload_credential_version_counters (
  agent_id TEXT PRIMARY KEY REFERENCES agent_registry(agent_id),
  next_version INTEGER NOT NULL CHECK(next_version>=2),
  updated_at_epoch_seconds INTEGER NOT NULL CHECK(updated_at_epoch_seconds>=0)
);

INSERT INTO agent_workload_credential_version_counters
  (agent_id,next_version,updated_at_epoch_seconds)
SELECT agent_id,MAX(credential_version)+1,CAST(strftime('%s','now') AS INTEGER)
FROM agent_workload_identities
GROUP BY agent_id;

CREATE TRIGGER trg_agent_workload_credential_version_counter_insert_guard
BEFORE INSERT ON agent_workload_credential_version_counters
WHEN NEW.next_version<2
  OR NOT EXISTS (SELECT 1 FROM agent_registry WHERE agent_id=NEW.agent_id)
BEGIN
  SELECT RAISE(ABORT,'credential version counter requires a registered agent and positive allocation range');
END;

CREATE TRIGGER trg_agent_workload_credential_version_counter_update_guard
BEFORE UPDATE ON agent_workload_credential_version_counters
WHEN NEW.agent_id IS NOT OLD.agent_id
  OR NEW.next_version<>OLD.next_version+1
  OR NEW.updated_at_epoch_seconds<OLD.updated_at_epoch_seconds
BEGIN
  SELECT RAISE(ABORT,'credential version counter must advance exactly once');
END;

CREATE TRIGGER trg_agent_workload_credential_version_counter_no_delete
BEFORE DELETE ON agent_workload_credential_version_counters
BEGIN
  SELECT RAISE(ABORT,'credential version counters are retained');
END;
