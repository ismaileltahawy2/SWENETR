-- Invalidate review-ready reconciliation cases whenever a source fact changes.
-- Snapshots remain immutable; a later refresh must create the next evidence version.
-- This migration only fences stale review readiness. It does not resolve tasks or retry effects.

CREATE TRIGGER trg_agent_reconciliation_task_change_invalidate
AFTER UPDATE OF status,input_sha256,updated_at_epoch_seconds,policy_version ON agent_tasks
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=NEW.task_id AND c.status='ready_for_review'
    AND (NEW.status<>'needs_human_review'
      OR NEW.input_sha256<>OLD.input_sha256
      OR NEW.updated_at_epoch_seconds<>OLD.updated_at_epoch_seconds
      OR NEW.policy_version<>OLD.policy_version)
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=NEW.task_id AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','task_source_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_tasks','task_id',NEW.task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=NEW.task_id AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='task_source_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;

CREATE TRIGGER trg_agent_reconciliation_intents_insert_invalidate
AFTER INSERT ON agent_effect_intents
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=NEW.task_id AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=NEW.task_id AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_effect_intents_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_effect_intents','task_id',task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=NEW.task_id AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_effect_intents_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;

CREATE TRIGGER trg_agent_reconciliation_intents_update_invalidate
AFTER UPDATE ON agent_effect_intents
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=NEW.task_id AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=NEW.task_id AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_effect_intents_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_effect_intents','task_id',task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=NEW.task_id AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_effect_intents_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;

CREATE TRIGGER trg_agent_reconciliation_task_leases_insert_invalidate
AFTER INSERT ON agent_task_leases
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=NEW.task_id AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=NEW.task_id AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_task_leases_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_task_leases','task_id',task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=NEW.task_id AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_task_leases_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;

CREATE TRIGGER trg_agent_reconciliation_task_leases_update_invalidate
AFTER UPDATE ON agent_task_leases
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=NEW.task_id AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=NEW.task_id AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_task_leases_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_task_leases','task_id',task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=NEW.task_id AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_task_leases_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;

CREATE TRIGGER trg_agent_reconciliation_task_dispatches_insert_invalidate
AFTER INSERT ON agent_task_dispatches
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=NEW.task_id AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=NEW.task_id AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_task_dispatches_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_task_dispatches','task_id',task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=NEW.task_id AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_task_dispatches_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;

CREATE TRIGGER trg_agent_reconciliation_task_dispatches_update_invalidate
AFTER UPDATE ON agent_task_dispatches
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=NEW.task_id AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=NEW.task_id AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_task_dispatches_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_task_dispatches','task_id',task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=NEW.task_id AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_task_dispatches_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;

CREATE TRIGGER trg_agent_reconciliation_execution_attempts_insert_invalidate
AFTER INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=(SELECT task_id FROM agent_effect_intents WHERE effect_id=NEW.effect_id) AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=(SELECT task_id FROM agent_effect_intents WHERE effect_id=NEW.effect_id) AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_effect_execution_attempts_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_effect_execution_attempts','task_id',task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=(SELECT task_id FROM agent_effect_intents WHERE effect_id=NEW.effect_id) AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_effect_execution_attempts_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;

CREATE TRIGGER trg_agent_reconciliation_execution_attempts_update_invalidate
AFTER UPDATE ON agent_effect_execution_attempts
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=(SELECT task_id FROM agent_effect_intents WHERE effect_id=NEW.effect_id) AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=(SELECT task_id FROM agent_effect_intents WHERE effect_id=NEW.effect_id) AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_effect_execution_attempts_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_effect_execution_attempts','task_id',task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=(SELECT task_id FROM agent_effect_intents WHERE effect_id=NEW.effect_id) AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_effect_execution_attempts_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;

CREATE TRIGGER trg_agent_reconciliation_verification_evidence_insert_invalidate
AFTER INSERT ON agent_effect_verification_evidence
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=(SELECT effect.task_id FROM agent_effect_intents effect JOIN agent_effect_execution_attempts attempt ON attempt.effect_id=effect.effect_id WHERE attempt.attempt_id=NEW.attempt_id) AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=(SELECT effect.task_id FROM agent_effect_intents effect JOIN agent_effect_execution_attempts attempt ON attempt.effect_id=effect.effect_id WHERE attempt.attempt_id=NEW.attempt_id) AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_effect_verification_evidence_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_effect_verification_evidence','task_id',task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=(SELECT effect.task_id FROM agent_effect_intents effect JOIN agent_effect_execution_attempts attempt ON attempt.effect_id=effect.effect_id WHERE attempt.attempt_id=NEW.attempt_id) AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_effect_verification_evidence_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;

CREATE TRIGGER trg_agent_reconciliation_verification_evidence_update_invalidate
AFTER UPDATE ON agent_effect_verification_evidence
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=(SELECT effect.task_id FROM agent_effect_intents effect JOIN agent_effect_execution_attempts attempt ON attempt.effect_id=effect.effect_id WHERE attempt.attempt_id=NEW.attempt_id) AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=(SELECT effect.task_id FROM agent_effect_intents effect JOIN agent_effect_execution_attempts attempt ON attempt.effect_id=effect.effect_id WHERE attempt.attempt_id=NEW.attempt_id) AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_effect_verification_evidence_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_effect_verification_evidence','task_id',task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=(SELECT effect.task_id FROM agent_effect_intents effect JOIN agent_effect_execution_attempts attempt ON attempt.effect_id=effect.effect_id WHERE attempt.attempt_id=NEW.attempt_id) AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_effect_verification_evidence_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;



-- Append-only task events are also part of the task's execution evidence.
-- A late event must fence an already-ready reconciliation snapshot.
CREATE TRIGGER trg_agent_reconciliation_task_events_insert_invalidate
AFTER INSERT ON agent_task_events
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=NEW.task_id AND c.status='ready_for_review'
)
BEGIN
  UPDATE agent_task_reconciliation_cases
  SET status='blocked',updated_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE task_id=NEW.task_id AND status='ready_for_review';
  INSERT INTO agent_task_reconciliation_case_events
    (event_id,case_id,from_status,to_status,event_type,actor_principal_type,actor_principal_id,
     reason_code,evidence_version,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
  SELECT 'invalidate:'||lower(hex(randomblob(16))),case_id,'ready_for_review','blocked','blocked',
    'system','system:reconciliation-invalidator','agent_task_events_changed',
    current_evidence_version,current_evidence_sha256,
    json_object('source','agent_task_events','task_id',NEW.task_id),
    'invalidate:'||lower(hex(randomblob(16))),CAST(strftime('%s','now') AS INTEGER)
  FROM agent_task_reconciliation_cases
  WHERE task_id=NEW.task_id AND status='blocked' AND current_evidence_version>0
    AND current_evidence_sha256 IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_task_events_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;
