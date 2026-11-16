-- HR3j hardening: cover source re-parenting and deletion in the request snapshot revision.
-- A deletion is represented as an immutable invalidation event with operation='update'
-- because the HR3g invalidation table's original operation CHECK is insert/update.

CREATE TRIGGER trg_cancel_request_revision_task_move_old
AFTER UPDATE OF mission_id ON agent_tasks
WHEN OLD.mission_id IS NOT NEW.mission_id
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=OLD.mission_id;
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_tasks',OLD.task_id,'update',
    CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r WHERE r.mission_id=OLD.mission_id;
END;

CREATE TRIGGER trg_cancel_request_revision_dispatch_move_old
AFTER UPDATE OF task_id ON agent_task_dispatches
WHEN OLD.task_id IS NOT NEW.task_id
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=OLD.task_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_task_dispatches',OLD.dispatch_id,'update',
    CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r
  JOIN agent_tasks t ON t.mission_id=r.mission_id WHERE t.task_id=OLD.task_id;
END;

CREATE TRIGGER trg_cancel_request_revision_lease_move_old
AFTER UPDATE OF task_id ON agent_task_leases
WHEN OLD.task_id IS NOT NEW.task_id
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=OLD.task_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_task_leases',OLD.lease_id,'update',
    CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r
  JOIN agent_tasks t ON t.mission_id=r.mission_id WHERE t.task_id=OLD.task_id;
END;

CREATE TRIGGER trg_cancel_request_revision_effect_move_old
AFTER UPDATE OF task_id ON agent_effect_intents
WHEN OLD.task_id IS NOT NEW.task_id
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=OLD.task_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_intents',OLD.effect_id,'update',
    CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r
  JOIN agent_tasks t ON t.mission_id=r.mission_id WHERE t.task_id=OLD.task_id;
END;

CREATE TRIGGER trg_cancel_request_revision_attempt_move_old
AFTER UPDATE OF effect_id ON agent_effect_execution_attempts
WHEN OLD.effect_id IS NOT NEW.effect_id
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=OLD.effect_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_execution_attempts',OLD.attempt_id,'update',
    CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r
  JOIN agent_effect_intents e ON e.effect_id=OLD.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_cancel_request_revision_verification_update
AFTER UPDATE ON agent_effect_verification_evidence
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id JOIN agent_effect_execution_attempts a ON a.effect_id=e.effect_id WHERE a.attempt_id=NEW.attempt_id AND e.effect_id=NEW.effect_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_verification_evidence',NEW.verification_id,'update',
    CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r
  JOIN agent_effect_intents e ON e.effect_id=NEW.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_cancel_request_revision_verification_move_old
AFTER UPDATE OF effect_id,attempt_id ON agent_effect_verification_evidence
WHEN OLD.effect_id IS NOT NEW.effect_id OR OLD.attempt_id IS NOT NEW.attempt_id
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions
  SET source_revision=source_revision+1
  WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id JOIN agent_effect_execution_attempts a ON a.effect_id=e.effect_id WHERE a.attempt_id=OLD.attempt_id AND e.effect_id=OLD.effect_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_verification_evidence',OLD.verification_id,'update',
    CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r
  JOIN agent_effect_intents e ON e.effect_id=OLD.effect_id
  JOIN agent_tasks t ON t.task_id=e.task_id WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_cancel_request_revision_task_delete
BEFORE DELETE ON agent_tasks
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions SET source_revision=source_revision+1 WHERE mission_id=OLD.mission_id;
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_tasks',OLD.task_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r WHERE r.mission_id=OLD.mission_id;
END;

CREATE TRIGGER trg_cancel_request_revision_dispatch_delete
BEFORE DELETE ON agent_task_dispatches
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions SET source_revision=source_revision+1 WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=OLD.task_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_task_dispatches',OLD.dispatch_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_tasks t ON t.task_id=OLD.task_id WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_cancel_request_revision_lease_delete
BEFORE DELETE ON agent_task_leases
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions SET source_revision=source_revision+1 WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=OLD.task_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_task_leases',OLD.lease_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_tasks t ON t.task_id=OLD.task_id WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_cancel_request_revision_effect_delete
BEFORE DELETE ON agent_effect_intents
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions SET source_revision=source_revision+1 WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=OLD.task_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_intents',OLD.effect_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_tasks t ON t.task_id=OLD.task_id WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_cancel_request_revision_attempt_delete
BEFORE DELETE ON agent_effect_execution_attempts
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions SET source_revision=source_revision+1 WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=OLD.effect_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_execution_attempts',OLD.attempt_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_effect_intents e ON e.effect_id=OLD.effect_id JOIN agent_tasks t ON t.task_id=e.task_id WHERE r.mission_id=t.mission_id;
END;

CREATE TRIGGER trg_cancel_request_revision_verification_delete
BEFORE DELETE ON agent_effect_verification_evidence
BEGIN
  UPDATE agent_mission_cancellation_request_source_revisions SET source_revision=source_revision+1 WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id JOIN agent_effect_execution_attempts a ON a.effect_id=e.effect_id WHERE a.attempt_id=OLD.attempt_id AND e.effect_id=OLD.effect_id);
  INSERT OR IGNORE INTO agent_mission_cancellation_request_invalidations
    (invalidation_id,request_id,mission_id,source_table,source_id,operation,observed_at_epoch_seconds,evidence_sha256)
  SELECT lower(hex(randomblob(16))),r.request_id,r.mission_id,'agent_effect_verification_evidence',OLD.verification_id,'update',CAST(strftime('%s','now') AS INTEGER),lower(hex(randomblob(32)))
  FROM agent_mission_cancellation_requests r JOIN agent_effect_intents e ON e.effect_id=OLD.effect_id JOIN agent_tasks t ON t.task_id=e.task_id WHERE r.mission_id=t.mission_id;
END;