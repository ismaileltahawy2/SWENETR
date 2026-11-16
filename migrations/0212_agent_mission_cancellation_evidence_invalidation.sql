-- Invalidate cancellation requests whenever mission execution evidence changes.
-- The request remains immutable; a fresh request is required after any such change.
CREATE TABLE agent_mission_cancellation_request_invalidations (
  invalidation_id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES agent_mission_cancellation_requests(request_id),
  mission_id TEXT NOT NULL REFERENCES agent_missions(mission_id),
  source_table TEXT NOT NULL CHECK(source_table IN (
    'agent_missions','agent_tasks','agent_task_dispatches','agent_task_leases',
    'agent_task_events','agent_effect_intents','agent_effect_execution_attempts',
    'agent_effect_verification_evidence'
  )),
  source_id TEXT NOT NULL CHECK(length(trim(source_id))>0),
  operation TEXT NOT NULL CHECK(operation IN ('insert','update')),
  observed_at_epoch_seconds INTEGER NOT NULL CHECK(observed_at_epoch_seconds>=0),
  evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  UNIQUE(request_id,source_table,source_id,operation)
);
CREATE INDEX idx_agent_cancellation_invalidations_request
  ON agent_mission_cancellation_request_invalidations(request_id,observed_at_epoch_seconds);

CREATE TRIGGER trg_agent_cancellation_invalidation_no_update
BEFORE UPDATE ON agent_mission_cancellation_request_invalidations
BEGIN SELECT RAISE(ABORT,'cancellation invalidations are append-only'); END;
CREATE TRIGGER trg_agent_cancellation_invalidation_no_delete
BEFORE DELETE ON agent_mission_cancellation_request_invalidations
BEGIN SELECT RAISE(ABORT,'cancellation invalidations are retained'); END;

CREATE TRIGGER trg_agent_cancellation_decision_rejects_invalidated_request
BEFORE INSERT ON agent_mission_cancellation_decisions
WHEN EXISTS (
  SELECT 1 FROM agent_mission_cancellation_request_invalidations i
  WHERE i.request_id=NEW.request_id
)
BEGIN
  SELECT RAISE(ABORT,'cancellation request evidence changed after request creation; create a fresh request');
END;

CREATE TRIGGER trg_agent_cancellation_invalidate_mission_update
AFTER UPDATE ON agent_missions
WHEN NEW.mission_id IS NOT OLD.mission_id
  OR NEW.status IS NOT OLD.status
  OR NEW.updated_at_epoch_seconds IS NOT OLD.updated_at_epoch_seconds
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_missions',
    NEW.mission_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r WHERE r.mission_id=NEW.mission_id;
END;

CREATE TRIGGER trg_agent_cancellation_invalidate_task_insert
AFTER INSERT ON agent_tasks
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_tasks',
    NEW.task_id,'insert',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r WHERE r.mission_id=NEW.mission_id;
END;
CREATE TRIGGER trg_agent_cancellation_invalidate_task_update
AFTER UPDATE ON agent_tasks
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_tasks',
    NEW.task_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r WHERE r.mission_id=NEW.mission_id;
END;

CREATE TRIGGER trg_agent_cancellation_invalidate_dispatch_insert
AFTER INSERT ON agent_task_dispatches
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_task_dispatches',
    NEW.dispatch_id,'insert',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE r.mission_id=t.mission_id;
END;
CREATE TRIGGER trg_agent_cancellation_invalidate_dispatch_update
AFTER UPDATE ON agent_task_dispatches
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_task_dispatches',
    NEW.dispatch_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_agent_cancellation_invalidate_lease_insert
AFTER INSERT ON agent_task_leases
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_task_leases',
    NEW.lease_id,'insert',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE r.mission_id=t.mission_id;
END;
CREATE TRIGGER trg_agent_cancellation_invalidate_lease_update
AFTER UPDATE ON agent_task_leases
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_task_leases',
    NEW.lease_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_agent_cancellation_invalidate_task_event_insert
AFTER INSERT ON agent_task_events
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_task_events',
    NEW.event_id,'insert',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_agent_cancellation_invalidate_effect_insert
AFTER INSERT ON agent_effect_intents
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_intents',
    NEW.effect_id,'insert',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE r.mission_id=t.mission_id;
END;
CREATE TRIGGER trg_agent_cancellation_invalidate_effect_update
AFTER UPDATE ON agent_effect_intents
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_intents',
    NEW.effect_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_agent_cancellation_invalidate_attempt_insert
AFTER INSERT ON agent_effect_execution_attempts
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_execution_attempts',
    NEW.attempt_id,'insert',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r
  JOIN agent_effect_intents e ON e.effect_id=NEW.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id WHERE r.mission_id=t.mission_id;
END;
CREATE TRIGGER trg_agent_cancellation_invalidate_attempt_update
AFTER UPDATE ON agent_effect_execution_attempts
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_execution_attempts',
    NEW.attempt_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r
  JOIN agent_effect_intents e ON e.effect_id=NEW.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_agent_cancellation_invalidate_verification_insert
AFTER INSERT ON agent_effect_verification_evidence
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,
     observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_verification_evidence',
    NEW.verification_id,'insert',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r
  JOIN agent_effect_intents e ON e.effect_id=NEW.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id WHERE r.mission_id=t.mission_id;
END;
