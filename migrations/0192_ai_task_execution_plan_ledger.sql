-- Immutable declarative plans. Persisting a plan never dispatches it.
CREATE TABLE IF NOT EXISTS ai_task_execution_plans (
  plan_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL UNIQUE REFERENCES ai_task_runs(task_id),
  tenant_id TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  plan_digest TEXT NOT NULL CHECK (length(plan_digest)=71 AND substr(plan_digest,1,7)='sha256:'),
  plan_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plan_task_guard
BEFORE INSERT ON ai_task_execution_plans
WHEN NOT EXISTS (
  SELECT 1 FROM ai_task_runs r
  WHERE r.task_id=NEW.task_id
    AND r.tenant_id=NEW.tenant_id
    AND json_extract(r.envelope_json,'$.policyVersion')=NEW.policy_version
    AND json_extract(r.envelope_json,'$.mode') IN ('read','prepare')
    AND julianday(NEW.created_at)>=julianday(r.created_at)
    AND julianday(NEW.created_at)<=julianday(json_extract(r.envelope_json,'$.expiresAt'))
)
BEGIN
  SELECT RAISE(ABORT, 'execution plan must bind to a live read/prepare task');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plan_content_guard
BEFORE INSERT ON ai_task_execution_plans
WHEN json_extract(NEW.plan_json,'$.planId')<>NEW.plan_id
  OR json_extract(NEW.plan_json,'$.taskId')<>NEW.task_id
  OR json_extract(NEW.plan_json,'$.tenantId')<>NEW.tenant_id
  OR json_extract(NEW.plan_json,'$.policyVersion')<>NEW.policy_version
  OR json_extract(NEW.plan_json,'$.planDigest')<>NEW.plan_digest
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.plan_json,'$.steps') step
    WHERE json_extract(step.value,'$.operation')='execute'
  )
BEGIN
  SELECT RAISE(ABORT, 'plan content mismatch or executable operation is disabled');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plans_no_update
BEFORE UPDATE ON ai_task_execution_plans
BEGIN
  SELECT RAISE(ABORT, 'AI execution plans are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_execution_plans_no_delete
BEFORE DELETE ON ai_task_execution_plans
BEGIN
  SELECT RAISE(ABORT, 'AI execution plans are append-only');
END;
