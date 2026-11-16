-- Append-only mission lifecycle events and guarded aggregate status transitions.
CREATE TABLE agent_mission_events (
  event_id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL REFERENCES agent_missions(mission_id),
  from_status TEXT CHECK(from_status IS NULL OR from_status IN
    ('queued','planning','ready','running','needs_human_review','succeeded','failed','cancelled','abstained')),
  to_status TEXT NOT NULL CHECK(to_status IN
    ('queued','planning','ready','running','needs_human_review','succeeded','failed','cancelled','abstained')),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  actor_principal_type TEXT NOT NULL CHECK(actor_principal_type IN ('agent','service','user','system')),
  actor_principal_id TEXT NOT NULL CHECK(length(trim(actor_principal_id))>0),
  task_snapshot_sha256 TEXT NOT NULL CHECK(length(task_snapshot_sha256)=64 AND task_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  details_json TEXT NOT NULL CHECK(json_valid(details_json)),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0)
);
CREATE INDEX idx_agent_mission_events_mission_time
  ON agent_mission_events(mission_id,created_at_epoch_seconds);

CREATE TRIGGER trg_agent_mission_status_transition_guard
BEFORE UPDATE OF status ON agent_missions
WHEN NEW.status IS NOT OLD.status
 AND NOT (
   (OLD.status='queued' AND NEW.status IN ('planning','ready','running','needs_human_review','succeeded','failed','cancelled','abstained'))
   OR (OLD.status='planning' AND NEW.status IN ('ready','running','needs_human_review','succeeded','failed','cancelled','abstained'))
   OR (OLD.status='ready' AND NEW.status IN ('running','needs_human_review','succeeded','failed','cancelled','abstained'))
   OR (OLD.status='running' AND NEW.status IN ('needs_human_review','succeeded','failed','cancelled','abstained'))
   OR (OLD.status='needs_human_review' AND NEW.status IN ('running','failed','cancelled','succeeded'))
 )
BEGIN SELECT RAISE(ABORT,'mission lifecycle transition is not permitted'); END;

CREATE TRIGGER trg_agent_mission_event_matches_state
BEFORE INSERT ON agent_mission_events
WHEN NOT EXISTS (
  SELECT 1 FROM agent_missions
  WHERE mission_id=NEW.mission_id AND status=NEW.to_status
)
BEGIN SELECT RAISE(ABORT,'mission event must describe the persisted aggregate state'); END;

CREATE TRIGGER trg_agent_mission_events_no_update
BEFORE UPDATE ON agent_mission_events
BEGIN SELECT RAISE(ABORT,'mission events are append-only'); END;
CREATE TRIGGER trg_agent_mission_events_no_delete
BEFORE DELETE ON agent_mission_events
BEGIN SELECT RAISE(ABORT,'mission events are append-only'); END;
