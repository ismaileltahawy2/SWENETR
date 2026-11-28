-- Any new append-only task event invalidates a previously ready reconciliation
-- snapshot. The evidence aggregate must be refreshed against the changed event history.
CREATE TRIGGER trg_agent_reconciliation_task_events_insert_invalidate
AFTER INSERT ON agent_task_events
WHEN EXISTS (
  SELECT 1 FROM agent_task_reconciliation_cases c
  WHERE c.task_id=NEW.task_id AND c.status='ready_for_review'
)
BEGIN
  -- The case-event insert guard requires the case pointer to already reflect
  -- the destination status. Update first; the following append is in the same
  -- SQLite statement transaction and rolls the update back if evidence fails.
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
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_reconciliation_case_events e
      WHERE e.case_id=agent_task_reconciliation_cases.case_id
        AND e.reason_code='agent_task_events_changed'
        AND e.created_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
    );
END;
