-- Any new append-only task event invalidates a previously ready reconciliation
-- snapshot. The case must transition first because the event guard validates the
-- persisted case state at INSERT time; both writes remain atomic in the task-event
-- statement transaction.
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
  WHERE task_id=NEW.task_id AND status='blocked'
    AND current_evidence_version>0 AND current_evidence_sha256 IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events prior
      WHERE prior.case_id=agent_task_reconciliation_cases.case_id
        AND prior.to_status='ready_for_review'
        AND prior.evidence_version=current_evidence_version
        AND prior.evidence_sha256=current_evidence_sha256
    );
END;
