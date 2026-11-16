-- Versioned, immutable task-level reconciliation evidence.
-- This migration stores evidence snapshots only; it does not authorize task transitions,
-- retries, redispatch, provider calls, or financial/domain mutations.

CREATE TABLE agent_task_reconciliation_cases (
  case_id TEXT PRIMARY KEY CHECK(length(trim(case_id))>0),
  task_id TEXT NOT NULL UNIQUE REFERENCES agent_tasks(task_id),
  mission_id TEXT NOT NULL REFERENCES agent_missions(mission_id),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN
    ('open','evidence_pending','ready_for_review','blocked','resolved')),
  opened_reason TEXT NOT NULL CHECK(length(trim(opened_reason))>0),
  opened_by_principal_type TEXT NOT NULL CHECK(opened_by_principal_type IN ('agent','service','user','system')),
  opened_by_principal_id TEXT NOT NULL CHECK(length(trim(opened_by_principal_id))>0),
  current_evidence_version INTEGER NOT NULL DEFAULT 0 CHECK(current_evidence_version>=0),
  current_evidence_sha256 TEXT CHECK(current_evidence_sha256 IS NULL OR
    (length(current_evidence_sha256)=64 AND current_evidence_sha256 NOT GLOB '*[^0-9a-f]*')),
  resolution_code TEXT,
  resolution_event_id TEXT,
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  updated_at_epoch_seconds INTEGER NOT NULL CHECK(updated_at_epoch_seconds>=created_at_epoch_seconds),
  UNIQUE(case_id,task_id,mission_id,tenant_id)
);

CREATE INDEX idx_agent_task_reconciliation_cases_status
  ON agent_task_reconciliation_cases(status,updated_at_epoch_seconds);

CREATE TABLE agent_task_reconciliation_evidence_snapshots (
  snapshot_id TEXT PRIMARY KEY CHECK(length(trim(snapshot_id))>0),
  case_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  mission_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  evidence_version INTEGER NOT NULL CHECK(evidence_version>0),
  aggregate_classification TEXT NOT NULL CHECK(aggregate_classification IN
    ('no_effect_proven','all_effects_applied','partial_effects','outcome_unknown',
     'integrity_error','no_effects_prepared')),
  task_input_sha256 TEXT NOT NULL CHECK(length(task_input_sha256)=64 AND task_input_sha256 NOT GLOB '*[^0-9a-f]*'),
  task_updated_at_epoch_seconds INTEGER NOT NULL CHECK(task_updated_at_epoch_seconds>=0),
  policy_version TEXT NOT NULL CHECK(length(trim(policy_version))>0),
  effect_count INTEGER NOT NULL CHECK(effect_count>=0),
  attempt_count INTEGER NOT NULL CHECK(attempt_count>=0),
  verification_count INTEGER NOT NULL CHECK(verification_count>=0),
  evidence_count INTEGER NOT NULL CHECK(evidence_count>=0),
  evidence_json TEXT NOT NULL CHECK(json_valid(evidence_json)),
  evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  observed_from_epoch_seconds INTEGER NOT NULL CHECK(observed_from_epoch_seconds>=0),
  observed_through_epoch_seconds INTEGER NOT NULL CHECK(observed_through_epoch_seconds>=observed_from_epoch_seconds),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=observed_through_epoch_seconds),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  FOREIGN KEY(case_id,task_id,mission_id,tenant_id)
    REFERENCES agent_task_reconciliation_cases(case_id,task_id,mission_id,tenant_id)
);

CREATE UNIQUE INDEX idx_agent_task_reconciliation_snapshot_version
  ON agent_task_reconciliation_evidence_snapshots(case_id,evidence_version);
CREATE INDEX idx_agent_task_reconciliation_snapshot_task
  ON agent_task_reconciliation_evidence_snapshots(task_id,evidence_version);

CREATE TABLE agent_task_reconciliation_case_events (
  event_id TEXT PRIMARY KEY CHECK(length(trim(event_id))>0),
  case_id TEXT NOT NULL REFERENCES agent_task_reconciliation_cases(case_id),
  from_status TEXT CHECK(from_status IS NULL OR from_status IN
    ('open','evidence_pending','ready_for_review','blocked','resolved')),
  to_status TEXT NOT NULL CHECK(to_status IN
    ('open','evidence_pending','ready_for_review','blocked','resolved')),
  event_type TEXT NOT NULL CHECK(event_type IN
    ('opened','evidence_refreshed','ready_for_review','blocked','resolved')),
  actor_principal_type TEXT NOT NULL CHECK(actor_principal_type IN ('agent','service','user','system')),
  actor_principal_id TEXT NOT NULL CHECK(length(trim(actor_principal_id))>0),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  evidence_version INTEGER NOT NULL DEFAULT 0 CHECK(evidence_version>=0),
  evidence_sha256 TEXT CHECK(evidence_sha256 IS NULL OR
    (length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*')),
  details_json TEXT NOT NULL CHECK(json_valid(details_json)),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0)
);

CREATE INDEX idx_agent_task_reconciliation_case_events
  ON agent_task_reconciliation_case_events(case_id,created_at_epoch_seconds);

-- A case can only be opened for a quarantined task in the same tenant and mission.
CREATE TRIGGER trg_agent_task_reconciliation_case_insert_guard
BEFORE INSERT ON agent_task_reconciliation_cases
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.updated_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NOT EXISTS (
    SELECT 1 FROM agent_tasks task
    JOIN agent_missions mission ON mission.mission_id=task.mission_id
    WHERE task.task_id=NEW.task_id
      AND task.mission_id=NEW.mission_id
      AND task.tenant_id=NEW.tenant_id
      AND mission.tenant_id=NEW.tenant_id
      AND task.status='needs_human_review'
  )
BEGIN
  SELECT RAISE(ABORT,'reconciliation case requires the exact quarantined task and tenant');
END;

CREATE TRIGGER trg_agent_task_reconciliation_case_identity_immutable
BEFORE UPDATE OF task_id,mission_id,tenant_id,opened_reason,opened_by_principal_type,
  opened_by_principal_id,created_at_epoch_seconds ON agent_task_reconciliation_cases
BEGIN
  SELECT RAISE(ABORT,'reconciliation case identity is immutable');
END;

-- A snapshot must be the next version and bind to the task's current quarantined state.
CREATE TRIGGER trg_agent_task_reconciliation_snapshot_insert_guard
BEFORE INSERT ON agent_task_reconciliation_evidence_snapshots
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.observed_through_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NOT EXISTS (
    SELECT 1
    FROM agent_task_reconciliation_cases c
    JOIN agent_tasks task ON task.task_id=c.task_id
    JOIN agent_missions mission ON mission.mission_id=c.mission_id
    WHERE c.case_id=NEW.case_id
      AND c.task_id=NEW.task_id
      AND c.mission_id=NEW.mission_id
      AND c.tenant_id=NEW.tenant_id
      AND c.current_evidence_version+1=NEW.evidence_version
      AND task.status='needs_human_review'
      AND task.input_sha256=NEW.task_input_sha256
      AND task.updated_at_epoch_seconds=NEW.task_updated_at_epoch_seconds
      AND task.policy_version=NEW.policy_version
      AND mission.tenant_id=NEW.tenant_id
  )
BEGIN
  SELECT RAISE(ABORT,'evidence snapshot must bind to the next version of the exact unchanged quarantined task');
END;

-- The snapshot insert atomically advances the case pointer. Only no-effect evidence
-- can become ready for human review; applied/partial/unknown outcomes remain blocked.
CREATE TRIGGER trg_agent_task_reconciliation_snapshot_advance_case
AFTER INSERT ON agent_task_reconciliation_evidence_snapshots
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET current_evidence_version=NEW.evidence_version,
      current_evidence_sha256=NEW.evidence_sha256,
      status=CASE
        WHEN NEW.aggregate_classification IN ('no_effect_proven','no_effects_prepared')
          THEN 'ready_for_review'
        ELSE 'blocked'
      END,
      updated_at_epoch_seconds=NEW.created_at_epoch_seconds
  WHERE case_id=NEW.case_id;
END;

CREATE TRIGGER trg_agent_task_reconciliation_snapshots_no_update
BEFORE UPDATE ON agent_task_reconciliation_evidence_snapshots
BEGIN
  SELECT RAISE(ABORT,'reconciliation evidence snapshots are immutable');
END;

CREATE TRIGGER trg_agent_task_reconciliation_snapshots_no_delete
BEFORE DELETE ON agent_task_reconciliation_evidence_snapshots
BEGIN
  SELECT RAISE(ABORT,'reconciliation evidence snapshots are retained as audit evidence');
END;

CREATE TRIGGER trg_agent_task_reconciliation_event_insert_guard
BEFORE INSERT ON agent_task_reconciliation_case_events
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NOT EXISTS (
    SELECT 1 FROM agent_task_reconciliation_cases c
    WHERE c.case_id=NEW.case_id
      AND c.status=NEW.to_status
      AND c.current_evidence_version=NEW.evidence_version
      AND (NEW.evidence_sha256 IS NULL OR c.current_evidence_sha256=NEW.evidence_sha256)
      AND (NEW.from_status IS NULL OR NEW.from_status IN
        ('open','evidence_pending','ready_for_review','blocked','resolved'))
  )
BEGIN
  SELECT RAISE(ABORT,'reconciliation event must describe the persisted case and evidence version');
END;

CREATE TRIGGER trg_agent_task_reconciliation_case_events_no_update
BEFORE UPDATE ON agent_task_reconciliation_case_events
BEGIN
  SELECT RAISE(ABORT,'reconciliation case events are append-only');
END;

CREATE TRIGGER trg_agent_task_reconciliation_case_events_no_delete
BEFORE DELETE ON agent_task_reconciliation_case_events
BEGIN
  SELECT RAISE(ABORT,'reconciliation case events are append-only');
END;
