-- Persist post-fence quiescence evidence with source-revision CAS and fail-closed invalidation.
CREATE TABLE agent_mission_cancellation_source_revisions (
  mission_id TEXT PRIMARY KEY REFERENCES agent_missions(mission_id),
  tenant_id TEXT NOT NULL,
  source_revision INTEGER NOT NULL CHECK(source_revision>=0),
  updated_at_epoch_seconds INTEGER NOT NULL CHECK(updated_at_epoch_seconds>=0)
);
INSERT INTO agent_mission_cancellation_source_revisions
  (mission_id,tenant_id,source_revision,updated_at_epoch_seconds)
SELECT mission_id,tenant_id,0,created_at_epoch_seconds
FROM agent_mission_cancellation_execution_fences;

CREATE TRIGGER trg_agent_cancellation_source_revision_insert_guard
BEFORE INSERT ON agent_mission_cancellation_source_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM agent_mission_cancellation_execution_fences f
  WHERE f.mission_id=NEW.mission_id AND f.tenant_id=NEW.tenant_id
)
BEGIN SELECT RAISE(ABORT,'source revision requires an exact cancellation execution fence'); END;

CREATE TRIGGER trg_agent_cancellation_source_revision_step_guard
BEFORE UPDATE ON agent_mission_cancellation_source_revisions
WHEN NEW.mission_id IS NOT OLD.mission_id OR NEW.tenant_id IS NOT OLD.tenant_id
  OR NEW.source_revision<>OLD.source_revision+1
  OR NEW.updated_at_epoch_seconds<OLD.updated_at_epoch_seconds
BEGIN SELECT RAISE(ABORT,'cancellation source revision must advance exactly once'); END;
CREATE TRIGGER trg_agent_cancellation_source_revision_no_delete
BEFORE DELETE ON agent_mission_cancellation_source_revisions
BEGIN SELECT RAISE(ABORT,'cancellation source revisions are retained'); END;

CREATE TRIGGER trg_agent_cancellation_fence_initializes_source_revision
AFTER INSERT ON agent_mission_cancellation_execution_fences
BEGIN
  INSERT OR IGNORE INTO agent_mission_cancellation_source_revisions
    (mission_id,tenant_id,source_revision,updated_at_epoch_seconds)
  VALUES (NEW.mission_id,NEW.tenant_id,0,NEW.created_at_epoch_seconds);
END;

CREATE TABLE agent_mission_cancellation_quiescence_cases (
  case_id TEXT PRIMARY KEY,
  fence_id TEXT NOT NULL UNIQUE REFERENCES agent_mission_cancellation_execution_fences(fence_id),
  decision_id TEXT NOT NULL REFERENCES agent_mission_cancellation_decisions(decision_id),
  request_id TEXT NOT NULL,
  mission_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('blocked','ready_for_finalization','finalized')),
  current_evidence_version INTEGER NOT NULL DEFAULT 0 CHECK(current_evidence_version>=0),
  current_evidence_sha256 TEXT CHECK(current_evidence_sha256 IS NULL OR
    (length(current_evidence_sha256)=64 AND current_evidence_sha256 NOT GLOB '*[^0-9a-f]*')),
  current_source_revision INTEGER NOT NULL DEFAULT 0 CHECK(current_source_revision>=0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  updated_at_epoch_seconds INTEGER NOT NULL CHECK(updated_at_epoch_seconds>=created_at_epoch_seconds),
  FOREIGN KEY(request_id,mission_id,tenant_id)
    REFERENCES agent_mission_cancellation_requests(request_id,mission_id,tenant_id)
);

CREATE TRIGGER trg_agent_cancellation_quiescence_case_insert_guard
BEFORE INSERT ON agent_mission_cancellation_quiescence_cases
WHEN NOT EXISTS (
  SELECT 1 FROM agent_mission_cancellation_execution_fences f
  JOIN agent_mission_cancellation_decisions d ON d.decision_id=f.decision_id
  JOIN agent_mission_cancellation_requests r ON r.request_id=f.request_id
  JOIN agent_missions m ON m.mission_id=f.mission_id
  JOIN agent_mission_cancellation_source_revisions rev ON rev.mission_id=f.mission_id
  WHERE f.fence_id=NEW.fence_id AND f.decision_id=NEW.decision_id
    AND f.request_id=NEW.request_id AND f.mission_id=NEW.mission_id
    AND f.tenant_id=NEW.tenant_id
    AND d.decision='approved' AND d.request_id=NEW.request_id
    AND r.tenant_id=NEW.tenant_id AND m.tenant_id=NEW.tenant_id
    AND m.plan_sha256=f.plan_sha256
    AND NEW.status='blocked' AND NEW.current_evidence_version=0
    AND NEW.current_source_revision=rev.source_revision
)
BEGIN SELECT RAISE(ABORT,'quiescence case must bind an exact approved decision and execution fence'); END;

CREATE TABLE agent_mission_cancellation_quiescence_snapshots (
  snapshot_id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_mission_cancellation_quiescence_cases(case_id),
  fence_id TEXT NOT NULL REFERENCES agent_mission_cancellation_execution_fences(fence_id),
  decision_id TEXT NOT NULL REFERENCES agent_mission_cancellation_decisions(decision_id),
  mission_id TEXT NOT NULL REFERENCES agent_missions(mission_id),
  tenant_id TEXT NOT NULL,
  evidence_version INTEGER NOT NULL CHECK(evidence_version>=1),
  source_revision INTEGER NOT NULL CHECK(source_revision>=0),
  classification TEXT NOT NULL CHECK(classification='quiescent'),
  snapshot_sha256 TEXT NOT NULL CHECK(length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
  eligible_task_ids_json TEXT NOT NULL CHECK(json_valid(eligible_task_ids_json)),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  UNIQUE(case_id,evidence_version)
);

CREATE TABLE agent_mission_cancellation_quiescence_events (
  event_id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_mission_cancellation_quiescence_cases(case_id),
  event_type TEXT NOT NULL CHECK(event_type IN ('snapshot_persisted','source_invalidated')),
  source_table TEXT CHECK(source_table IS NULL OR source_table IN (
    'agent_missions','agent_tasks','agent_task_dispatches','agent_task_leases',
    'agent_task_events','agent_effect_intents','agent_effect_execution_attempts',
    'agent_effect_verification_evidence'
  )),
  source_id TEXT,
  operation TEXT CHECK(operation IS NULL OR operation IN ('insert','update')),
  evidence_version INTEGER NOT NULL CHECK(evidence_version>=1),
  snapshot_sha256 TEXT NOT NULL CHECK(length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  source_revision INTEGER NOT NULL CHECK(source_revision>=0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  CHECK((event_type='snapshot_persisted' AND source_table IS NULL AND source_id IS NULL AND operation IS NULL)
     OR (event_type='source_invalidated' AND source_table IS NOT NULL AND source_id IS NOT NULL AND operation IS NOT NULL))
);

CREATE TRIGGER trg_agent_cancellation_quiescence_snapshot_insert_guard
BEFORE INSERT ON agent_mission_cancellation_quiescence_snapshots
WHEN NOT EXISTS (
  SELECT 1 FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.case_id=NEW.case_id AND c.fence_id=NEW.fence_id
    AND c.decision_id=NEW.decision_id AND c.mission_id=NEW.mission_id
    AND c.tenant_id=NEW.tenant_id
    AND NEW.evidence_version=c.current_evidence_version+1
    AND NEW.source_revision=r.source_revision
    AND NEW.classification='quiescent'
)
BEGIN SELECT RAISE(ABORT,'quiescence snapshot must match the next case version and current mission source revision'); END;

CREATE TRIGGER trg_agent_cancellation_quiescence_snapshot_no_update
BEFORE UPDATE ON agent_mission_cancellation_quiescence_snapshots
BEGIN SELECT RAISE(ABORT,'quiescence snapshots are immutable'); END;
CREATE TRIGGER trg_agent_cancellation_quiescence_snapshot_no_delete
BEFORE DELETE ON agent_mission_cancellation_quiescence_snapshots
BEGIN SELECT RAISE(ABORT,'quiescence snapshots are retained'); END;

CREATE TRIGGER trg_agent_cancellation_quiescence_case_update_guard
BEFORE UPDATE ON agent_mission_cancellation_quiescence_cases
WHEN NEW.case_id IS NOT OLD.case_id OR NEW.fence_id IS NOT OLD.fence_id
  OR NEW.decision_id IS NOT OLD.decision_id OR NEW.request_id IS NOT OLD.request_id
  OR NEW.mission_id IS NOT OLD.mission_id OR NEW.tenant_id IS NOT OLD.tenant_id
  OR NEW.created_at_epoch_seconds IS NOT OLD.created_at_epoch_seconds
  OR NEW.current_evidence_version<OLD.current_evidence_version
  OR NEW.current_source_revision<OLD.current_source_revision
  OR NEW.updated_at_epoch_seconds<OLD.updated_at_epoch_seconds
  OR NEW.status NOT IN ('blocked','ready_for_finalization','finalized')
  OR (NEW.status='blocked' AND (
    NEW.current_evidence_version<>OLD.current_evidence_version
    OR NEW.current_evidence_sha256 IS NOT OLD.current_evidence_sha256
  ))
  OR (NEW.status='ready_for_finalization' AND NOT EXISTS (
    SELECT 1 FROM agent_mission_cancellation_quiescence_snapshots s
    JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=s.mission_id
    WHERE s.case_id=NEW.case_id AND s.evidence_version=NEW.current_evidence_version
      AND s.snapshot_sha256=NEW.current_evidence_sha256
      AND s.source_revision=NEW.current_source_revision
      AND r.source_revision=NEW.current_source_revision
  ))
  OR (NEW.status='ready_for_finalization' AND NEW.current_evidence_version<=OLD.current_evidence_version)
BEGIN SELECT RAISE(ABORT,'quiescence case update must reference a fresh immutable current snapshot'); END;

CREATE TRIGGER trg_agent_cancellation_quiescence_case_no_delete
BEFORE DELETE ON agent_mission_cancellation_quiescence_cases
BEGIN SELECT RAISE(ABORT,'quiescence cases are retained'); END;

CREATE TRIGGER trg_agent_cancellation_quiescence_snapshot_persisted
AFTER INSERT ON agent_mission_cancellation_quiescence_snapshots
BEGIN
  UPDATE agent_mission_cancellation_quiescence_cases
  SET status='ready_for_finalization',current_evidence_version=NEW.evidence_version,
      current_evidence_sha256=NEW.snapshot_sha256,current_source_revision=NEW.source_revision,
      updated_at_epoch_seconds=NEW.created_at_epoch_seconds
  WHERE case_id=NEW.case_id;
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,evidence_version,snapshot_sha256,source_revision,
     idempotency_key,created_at_epoch_seconds)
  VALUES ('quiescence-snapshot:'||NEW.snapshot_id,NEW.case_id,'snapshot_persisted',
    NEW.evidence_version,NEW.snapshot_sha256,NEW.source_revision,
    'quiescence-snapshot-event:'||NEW.idempotency_key,NEW.created_at_epoch_seconds);
END;

CREATE TRIGGER trg_agent_cancellation_quiescence_events_no_update
BEFORE UPDATE ON agent_mission_cancellation_quiescence_events
BEGIN SELECT RAISE(ABORT,'quiescence events are append-only'); END;
CREATE TRIGGER trg_agent_cancellation_quiescence_events_no_delete
BEFORE DELETE ON agent_mission_cancellation_quiescence_events
BEGIN SELECT RAISE(ABORT,'quiescence events are append-only'); END;

-- Every post-fence source mutation advances a monotonic mission revision and
-- blocks any ready snapshot. The mutation and invalidation share one transaction.
CREATE TRIGGER trg_agent_cancellation_revision_mission_update
AFTER UPDATE ON agent_missions
WHEN NEW.status IS NOT OLD.status OR NEW.updated_at_epoch_seconds IS NOT OLD.updated_at_epoch_seconds
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=NEW.mission_id;
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=NEW.mission_id AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_missions',
    NEW.mission_id,'update',c.current_evidence_version,c.current_evidence_sha256,
    r.source_revision,'quiescence-invalidate:mission:'||NEW.mission_id||':'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=NEW.mission_id AND c.status='blocked'
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:mission:'||NEW.mission_id||':'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_task_insert
AFTER INSERT ON agent_tasks
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=NEW.mission_id;
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=NEW.mission_id AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_tasks',NEW.task_id,
    'insert',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_tasks:'||NEW.task_id||':insert:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=NEW.mission_id AND c.current_evidence_sha256 IS NOT NULL
    AND c.current_source_revision<r.source_revision
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_tasks:'||NEW.task_id||':insert:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_task_update
AFTER UPDATE ON agent_tasks
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=NEW.mission_id;
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=NEW.mission_id AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_tasks',NEW.task_id,
    'update',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_tasks:'||NEW.task_id||':update:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=NEW.mission_id AND c.current_evidence_sha256 IS NOT NULL
    AND c.current_source_revision<r.source_revision
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_tasks:'||NEW.task_id||':update:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_dispatch_insert
AFTER INSERT ON agent_task_dispatches
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_task_dispatches',
    NEW.dispatch_id,'insert',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_task_dispatches:'||NEW.dispatch_id||':insert:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_task_dispatches:'||NEW.dispatch_id||':insert:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_dispatch_update
AFTER UPDATE ON agent_task_dispatches
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_task_dispatches',
    NEW.dispatch_id,'update',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_task_dispatches:'||NEW.dispatch_id||':update:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_task_dispatches:'||NEW.dispatch_id||':update:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_lease_insert
AFTER INSERT ON agent_task_leases
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_task_leases',
    NEW.lease_id,'insert',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_task_leases:'||NEW.lease_id||':insert:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_task_leases:'||NEW.lease_id||':insert:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_lease_update
AFTER UPDATE ON agent_task_leases
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_task_leases',
    NEW.lease_id,'update',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_task_leases:'||NEW.lease_id||':update:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_task_leases:'||NEW.lease_id||':update:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_task_event_insert
AFTER INSERT ON agent_task_events
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_task_events',
    NEW.event_id,'insert',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_task_events:'||NEW.event_id||':insert:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_task_events:'||NEW.event_id||':insert:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_effect_insert
AFTER INSERT ON agent_effect_intents
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_effect_intents',
    NEW.effect_id,'insert',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_effect_intents:'||NEW.effect_id||':insert:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_effect_intents:'||NEW.effect_id||':insert:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_effect_update
AFTER UPDATE ON agent_effect_intents
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id);
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_effect_intents',
    NEW.effect_id,'update',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_effect_intents:'||NEW.effect_id||':update:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=(SELECT mission_id FROM agent_tasks WHERE task_id=NEW.task_id)
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_effect_intents:'||NEW.effect_id||':update:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_attempt_insert
AFTER INSERT ON agent_effect_execution_attempts
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id);
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id)
    AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_effect_execution_attempts',
    NEW.attempt_id,'insert',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_effect_execution_attempts:'||NEW.attempt_id||':insert:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id)
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_effect_execution_attempts:'||NEW.attempt_id||':insert:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_attempt_update
AFTER UPDATE ON agent_effect_execution_attempts
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id);
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id)
    AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_effect_execution_attempts',
    NEW.attempt_id,'update',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_effect_execution_attempts:'||NEW.attempt_id||':update:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id)
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_effect_execution_attempts:'||NEW.attempt_id||':update:'||r.source_revision);
END;

CREATE TRIGGER trg_agent_cancellation_revision_verification_insert
AFTER INSERT ON agent_effect_verification_evidence
BEGIN
  UPDATE agent_mission_cancellation_source_revisions SET source_revision=source_revision+1,
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id);
  UPDATE agent_mission_cancellation_quiescence_cases SET status='blocked',
    updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,CAST(strftime('%s','now') AS INTEGER))
  WHERE mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id)
    AND status='ready_for_finalization';
  INSERT INTO agent_mission_cancellation_quiescence_events
    (event_id,case_id,event_type,source_table,source_id,operation,evidence_version,
     snapshot_sha256,source_revision,idempotency_key,created_at_epoch_seconds)
  SELECT lower(hex(randomblob(16))),c.case_id,'source_invalidated','agent_effect_verification_evidence',
    NEW.verification_id,'insert',c.current_evidence_version,c.current_evidence_sha256,r.source_revision,
    'quiescence-invalidate:agent_effect_verification_evidence:'||NEW.verification_id||':insert:'||r.source_revision,
    CAST(strftime('%s','now') AS INTEGER)
  FROM agent_mission_cancellation_quiescence_cases c
  JOIN agent_mission_cancellation_source_revisions r ON r.mission_id=c.mission_id
  WHERE c.mission_id=(SELECT t.mission_id FROM agent_effect_intents e JOIN agent_tasks t ON t.task_id=e.task_id WHERE e.effect_id=NEW.effect_id)
    AND c.current_evidence_sha256 IS NOT NULL AND c.current_source_revision<r.source_revision AND c.status<>'finalized'
    AND NOT EXISTS (SELECT 1 FROM agent_mission_cancellation_quiescence_events e
      WHERE e.case_id=c.case_id AND e.idempotency_key='quiescence-invalidate:agent_effect_verification_evidence:'||NEW.verification_id||':insert:'||r.source_revision);
END;
