-- D1-safe effect-intent insert authorization guards.
-- The original effect-intent proof combined approval state and several task
-- predicates in one WHEN expression. Keep every predicate, but give each
-- independent invariant its own small trigger so D1's expression-depth limit
-- is not exceeded when the ordered migration chain is replayed.

DROP TRIGGER IF EXISTS trg_agent_effect_intent_insert_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_insert_task_state_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_insert_task_lease_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_insert_task_operation_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_insert_task_deadline_guard;

CREATE TRIGGER trg_agent_effect_intent_insert_guard
BEFORE INSERT ON agent_effect_intents
WHEN NEW.approval_id IS NOT NULL
  OR NOT (
    (NEW.approval_class='none' AND NEW.status='prepared')
    OR (NEW.approval_class IN ('human','owner') AND NEW.status='approval_pending')
  )
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_task_state_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_tasks t
  WHERE t.task_id=NEW.task_id
    AND t.status='running'
    AND t.execution_started_at_epoch_seconds IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_task_lease_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_tasks t
  WHERE t.task_id=NEW.task_id
    AND t.current_lease_id=NEW.lease_id
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_task_operation_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_tasks t
  WHERE t.task_id=NEW.task_id
    AND t.resource_type=NEW.resource_type
    AND t.resource_id=NEW.resource_id
    AND t.operation=NEW.operation
    AND t.policy_version=NEW.policy_version
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_task_deadline_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_tasks t
  WHERE t.task_id=NEW.task_id
    AND (t.deadline_epoch_seconds IS NULL OR t.deadline_epoch_seconds>=NEW.expires_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_dispatch_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_task_dispatches d
  WHERE d.dispatch_id=NEW.dispatch_id
    AND d.task_id=NEW.task_id
    AND d.status='claimed'
    AND d.workload_id=NEW.workload_id
    AND d.grant_id=NEW.grant_id
    AND d.policy_decision_id=NEW.policy_decision_id
    AND d.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_lease_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_task_leases l
  WHERE l.lease_id=NEW.lease_id
    AND l.task_id=NEW.task_id
    AND l.dispatch_id=NEW.dispatch_id
    AND l.workload_id=NEW.workload_id
    AND l.released_at_epoch_seconds IS NULL
    AND l.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
    AND l.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_workload_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_workload_identities w
  JOIN agent_tasks t ON t.task_id=NEW.task_id
  JOIN agent_registry a ON a.agent_id=w.agent_id
  WHERE w.workload_id=NEW.workload_id
    AND w.agent_id=t.assigned_agent_id
    AND w.status='active'
    AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND w.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
    AND a.lifecycle_state='active'
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_grant_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_capability_grants g
  JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
  JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE g.grant_id=NEW.grant_id
    AND g.workload_id=NEW.workload_id
    AND g.tenant_id=t.tenant_id
    AND g.capability_id=t.required_capability_id
    AND g.status='active'
    AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND g.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
    AND g.resource_type=NEW.resource_type
    AND g.resource_id=NEW.resource_id
    AND g.operation=NEW.operation
    AND g.policy_version=NEW.policy_version
    AND c.status='active'
    AND c.approval_class=NEW.approval_class
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_policy_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_policy_decisions p
  JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE p.decision_id=NEW.policy_decision_id
    AND p.decision='allow'
    AND p.workload_id=NEW.workload_id
    AND p.grant_id=NEW.grant_id
    AND p.tenant_id=t.tenant_id
    AND p.capability_id=t.required_capability_id
    AND p.resource_type=NEW.resource_type
    AND p.resource_id=NEW.resource_id
    AND p.operation=NEW.operation
    AND p.policy_version=NEW.policy_version
    AND p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
    AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;
