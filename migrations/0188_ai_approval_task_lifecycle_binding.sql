-- Couple one-time approval consumption to the durable task lifecycle.
-- A valid consumption INSERT is accepted only for the matching execute task
-- while it is awaiting approval. The trigger advances the task and appends
-- its event in the same SQLite statement/transaction.
CREATE TRIGGER IF NOT EXISTS trg_ai_approval_consumption_requires_waiting_task
BEFORE INSERT ON ai_human_approval_consumptions
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_task_runs r
  WHERE r.task_id=NEW.task_id
    AND r.state='awaiting_approval'
    AND r.mode='execute'
    AND r.approval_ref=NEW.approval_id
    AND r.principal_kind='human'
    AND r.principal_id=NEW.requester_id
    AND json_extract(r.envelope_json,'$.tenantId')=r.tenant_id
    AND json_extract(r.envelope_json,'$.policyVersion')=NEW.policy_version
    AND json_extract(r.envelope_json,'$.resourceScope[0].type')=NEW.resource_type
    AND json_extract(r.envelope_json,'$.resourceScope[0].id')=NEW.resource_id
    AND json_array_length(json_extract(r.envelope_json,'$.resourceScope'))=1
)
AND NOT EXISTS (
  SELECT 1 FROM ai_human_approval_consumptions existing
  WHERE existing.approval_id=NEW.approval_id
)
BEGIN
  SELECT RAISE(ABORT, 'approval consumption requires its matching task awaiting approval');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_approval_consumption_advances_task
AFTER INSERT ON ai_human_approval_consumptions
BEGIN
  UPDATE ai_task_runs
  SET state='executing',version=version+1,updated_at=NEW.consumed_at
  WHERE task_id=NEW.task_id
    AND state='awaiting_approval'
    AND mode='execute'
    AND approval_ref=NEW.approval_id
    AND principal_id=NEW.requester_id;

  INSERT INTO ai_task_state_events
    (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
  SELECT
    'ai-task-event:' || task_id || ':' || version,
    task_id,version,'awaiting_approval','executing',
    'human',NEW.approver_id,'human_approval_consumed',NEW.consumed_at
  FROM ai_task_runs
  WHERE task_id=NEW.task_id
    AND state='executing'
    AND approval_ref=NEW.approval_id;
END;
