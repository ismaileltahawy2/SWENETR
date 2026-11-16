-- HR3j: bind cancellation requests to a monotonic mission execution-source revision.
-- This closes the gap between the canonical evidence batch read and request INSERT.
ALTER TABLE agent_mission_cancellation_requests
  ADD COLUMN source_revision INTEGER NOT NULL DEFAULT 0 CHECK(source_revision>=0);

CREATE TABLE agent_mission_cancellation_request_source_revisions (
  mission_id TEXT PRIMARY KEY REFERENCES agent_missions(mission_id),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0 AND tenant_id<>'*'),
  source_revision INTEGER NOT NULL CHECK(source_revision>=0),
  updated_at_epoch_seconds INTEGER NOT NULL CHECK(updated_at_epoch_seconds>=0)
);

INSERT INTO agent_mission_cancellation_request_source_revisions
  (mission_id,tenant_id,source_revision,updated_at_epoch_seconds)
SELECT mission_id,tenant_id,0,created_at_epoch_seconds FROM agent_missions;

CREATE TRIGGER trg_cancel_request_source_revision_insert_guard
BEFORE INSERT ON agent_mission_cancellation_request_source_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM agent_missions m
  WHERE m.mission_id=NEW.mission_id AND m.tenant_id=NEW.tenant_id
)
BEGIN SELECT RAISE(ABORT,'cancellation request source revision requires an exact mission tenant'); END;

CREATE TRIGGER trg_cancel_request_source_revision_update_guard
BEFORE UPDATE ON agent_mission_cancellation_request_source_revisions
WHEN NEW.mission_id IS NOT OLD.mission_id
  OR NEW.tenant_id IS NOT OLD.tenant_id
  OR NEW.source_revision<>OLD.source_revision+1
  OR NEW.updated_at_epoch_seconds<OLD.updated_at_epoch_seconds
BEGIN SELECT RAISE(ABORT,'cancellation request source revision must advance exactly once'); END;

CREATE TRIGGER trg_cancel_request_source_revision_no_delete
BEFORE DELETE ON agent_mission_cancellation_request_source_revisions
BEGIN SELECT RAISE(ABORT,'cancellation request source revisions are retained'); END;

CREATE TRIGGER trg_cancel_request_source_revision_mission_insert
AFTER INSERT ON agent_missions
BEGIN
  INSERT INTO agent_mission_cancellation_request_source_revisions
    (mission_id,tenant_id,source_revision,updated_at_epoch_seconds)
  VALUES (NEW.mission_id,NEW.tenant_id,0,NEW.created_at_epoch_seconds);
END;

CREATE TRIGGER trg_cancel_request_source_revision_mission_update
AFTER UPDATE ON agent_missions
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1,
      updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,NEW.updated_at_epoch_seconds)
  WHERE mission_id=NEW.mission_id AND tenant_id=NEW.tenant_id;
END;

CREATE TRIGGER trg_cancel_request_source_revision_task_insert
AFTER INSERT ON agent_tasks
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=NEW.mission_id;
END;
CREATE TRIGGER trg_cancel_request_source_revision_task_update
AFTER UPDATE ON agent_tasks
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=NEW.mission_id;
END;

CREATE TRIGGER trg_cancel_request_source_revision_dispatch_insert
AFTER INSERT ON agent_task_dispatches
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
END;
CREATE TRIGGER trg_cancel_request_source_revision_dispatch_update
AFTER UPDATE ON agent_task_dispatches
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
END;

CREATE TRIGGER trg_cancel_request_source_revision_lease_insert
AFTER INSERT ON agent_task_leases
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
END;
CREATE TRIGGER trg_cancel_request_source_revision_lease_update
AFTER UPDATE ON agent_task_leases
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
END;

CREATE TRIGGER trg_cancel_request_source_revision_task_event_insert
AFTER INSERT ON agent_task_events
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
END;

CREATE TRIGGER trg_cancel_request_source_revision_effect_insert
AFTER INSERT ON agent_effect_intents
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
END;
CREATE TRIGGER trg_cancel_request_source_revision_effect_update
AFTER UPDATE ON agent_effect_intents
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
END;

CREATE TRIGGER trg_cancel_request_source_revision_attempt_insert
AFTER INSERT ON agent_effect_execution_attempts
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(
    SELECT t.mission_id FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id
  );
END;
CREATE TRIGGER trg_cancel_request_source_revision_attempt_update
AFTER UPDATE ON agent_effect_execution_attempts
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(
    SELECT t.mission_id FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id
  );
END;

CREATE TRIGGER trg_cancel_request_source_revision_verification_insert
AFTER INSERT ON agent_effect_verification_evidence
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(
    SELECT t.mission_id FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_effect_execution_attempts a ON a.effect_id=e.effect_id
    WHERE a.attempt_id=NEW.attempt_id AND e.effect_id=NEW.effect_id
  );
END;

-- Historical v1 requests predate source-revision binding. Preserve their
-- immutable records but quarantine them so they cannot be approved as fresh.
INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
  (invalidation_id,request_id,mission_id,source_table,source_id,operation,
   observed_at_epoch_seconds,evidence_sha256)
SELECT 'cancel-request-v1-revision-required:'||r.request_id,r.request_id,r.mission_id,
  'agent_missions',r.mission_id,'update',CAST(strftime('%s','now') AS INTEGER),
  lower(hex(randomblob(32)))
FROM agent_mission_cancellation_requests r
WHERE r.schema_version='v1';

CREATE TRIGGER trg_cancel_request_revision_insert_guard
BEFORE INSERT ON agent_mission_cancellation_requests
WHEN NEW.schema_version<>'v2'
 OR NOT EXISTS (
   SELECT 1 FROM agent_mission_cancellation_request_source_revisions rev
   JOIN agent_missions m ON m.mission_id=rev.mission_id
   WHERE rev.mission_id=NEW.mission_id AND rev.tenant_id=NEW.tenant_id
     AND rev.source_revision=NEW.source_revision
     AND m.tenant_id=NEW.tenant_id
 )
BEGIN SELECT RAISE(ABORT,'cancellation request must bind the current mission execution-source revision'); END;

CREATE TRIGGER trg_cancel_request_revision_no_update
BEFORE UPDATE OF source_revision ON agent_mission_cancellation_requests
BEGIN SELECT RAISE(ABORT,'cancellation request source revision is immutable'); END;
