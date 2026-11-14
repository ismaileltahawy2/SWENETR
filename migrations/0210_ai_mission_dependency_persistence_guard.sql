-- A dependent child may be persisted only after every declared prerequisite
-- has a durable child link and a terminal successful task state. This closes
-- the stale-caller-snapshot gap in the TypeScript coordinator.
CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_links_dependencies
BEFORE INSERT ON ai_mission_child_links
WHEN EXISTS (
  SELECT 1
  FROM ai_mission_plans plan
  JOIN json_each(plan.plan_json,'$.orderedSteps') step
  JOIN json_each(step.value,'$.dependsOn') dependency
  LEFT JOIN ai_mission_child_links prior_link
    ON prior_link.parent_task_id=NEW.parent_task_id
   AND prior_link.step_id=dependency.value
  LEFT JOIN ai_task_runs prior_task
    ON prior_task.task_id=prior_link.child_task_id
  WHERE plan.parent_task_id=NEW.parent_task_id
    AND json_extract(step.value,'$.stepId')=NEW.step_id
    AND (
      prior_link.child_task_id IS NULL
      OR prior_task.task_id IS NULL
      OR prior_task.state <> 'succeeded'
      OR prior_task.tenant_id <> NEW.tenant_id
      OR prior_task.principal_kind <> 'human'
      OR prior_task.principal_id <> NEW.principal_id
      OR prior_task.mode <> 'read'
      OR julianday(NEW.created_at) < julianday(prior_task.updated_at)
    )
)
BEGIN
  SELECT RAISE(ABORT, 'AI mission child dependencies are not durably satisfied');
END;
