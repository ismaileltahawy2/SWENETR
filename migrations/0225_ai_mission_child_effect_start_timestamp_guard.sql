-- External effect intents must be timestamped after the persisted start
-- boundary, not merely while a lease happens to be in the running phase.
DROP TRIGGER IF EXISTS trg_ai_mission_child_effect_intent_insert_guard;

CREATE TRIGGER trg_ai_mission_child_effect_intent_insert_guard
BEFORE INSERT ON ai_mission_child_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_mission_child_execution_leases execution
  JOIN ai_mission_child_dispatches dispatch
    ON dispatch.dispatch_id=execution.dispatch_id
   AND dispatch.task_id=execution.task_id
  JOIN ai_task_runs task ON task.task_id=execution.task_id
  JOIN ai_task_runs parent
    ON parent.task_id=dispatch.parent_task_id
   AND parent.tenant_id=dispatch.tenant_id
   AND parent.principal_kind='human'
   AND parent.principal_id=dispatch.principal_id
   AND parent.mode='read'
   AND parent.state='policy_checked'
   AND parent.version=dispatch.parent_version
  WHERE execution.execution_id=NEW.execution_id
    AND execution.task_id=NEW.task_id
    AND execution.status='claimed'
    AND execution.execution_phase='running'
    AND execution.execution_started_at IS NOT NULL
    AND julianday(NEW.prepared_at)>=julianday(execution.execution_started_at)
    AND julianday(execution.lease_expires_at)>julianday(NEW.prepared_at)
    AND task.state='dispatched'
    AND dispatch.agent_id=NEW.agent_id
    AND dispatch.claim_attempt=NEW.attempt
    AND julianday(NEW.prepared_at)<=julianday(json_extract(task.envelope_json,'$.expiresAt'))
    AND julianday(NEW.prepared_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
)
BEGIN
  SELECT RAISE(ABORT, 'effect intent must follow its live execution start');
END;
