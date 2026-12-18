-- Durable retry queue for mission aggregate reconciliation after task transitions.
-- Enqueue is part of the same D1 batch as every aggregate-affecting task transition.
CREATE TABLE agent_mission_aggregate_reconciliation_queue (
  mission_id TEXT PRIMARY KEY REFERENCES agent_missions(mission_id),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  requested_at_epoch_seconds INTEGER NOT NULL CHECK(requested_at_epoch_seconds>=0),
  request_revision INTEGER NOT NULL DEFAULT 1 CHECK(request_revision>=1),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
  last_attempt_at_epoch_seconds INTEGER,
  last_error_code TEXT,
  CHECK(last_attempt_at_epoch_seconds IS NULL OR last_attempt_at_epoch_seconds>=0)
);

CREATE INDEX idx_agent_mission_aggregate_reconciliation_queue_tenant_requested
  ON agent_mission_aggregate_reconciliation_queue(tenant_id,requested_at_epoch_seconds,mission_id);

CREATE TRIGGER trg_agent_mission_aggregate_reconciliation_queue_insert_owner
BEFORE INSERT ON agent_mission_aggregate_reconciliation_queue
WHEN NOT EXISTS (
  SELECT 1 FROM agent_missions
  WHERE mission_id=NEW.mission_id AND tenant_id=NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT,'mission aggregate reconciliation tenant does not own mission');
END;

CREATE TRIGGER trg_agent_mission_aggregate_reconciliation_queue_update_owner
BEFORE UPDATE OF mission_id,tenant_id ON agent_mission_aggregate_reconciliation_queue
WHEN NOT EXISTS (
  SELECT 1 FROM agent_missions
  WHERE mission_id=NEW.mission_id AND tenant_id=NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT,'mission aggregate reconciliation tenant does not own mission');
END;
