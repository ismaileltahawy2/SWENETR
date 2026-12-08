-- D1 expression-depth repair for owner approval insertion.
-- Preserve the complete owner-approval proof from 0195, but divide its
-- effect, task/mission, and execution lease/dispatch predicates into separate
-- BEFORE INSERT guards. Each guard independently fails closed. The existing
-- workload, capability-grant, and policy-decision guards remain independent.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_task_mission_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_execution_lease_guard;

-- Canonical approval/effect identity and temporal boundary.
CREATE TRIGGER trg_agent_approval_requires_live_owner_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class<>'owner'
  OR NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
  OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
  OR NEW.requester_principal_type<>'agent'
  OR NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    WHERE e.effect_sha256=NEW.effect_sha256
      AND e.policy_version=NEW.policy_version
      AND e.approval_class='owner'
      AND e.status='approval_pending'
      AND e.approval_id IS NULL
      AND e.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
      AND e.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
      AND e.workload_id=NEW.requester_principal_id
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;

-- Exact task and mission binding, including prevention of self-approval.
CREATE TRIGGER trg_agent_approval_owner_task_mission_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_missions m ON m.mission_id=t.mission_id
  WHERE e.effect_sha256=NEW.effect_sha256
    AND e.policy_version=NEW.policy_version
    AND e.approval_class='owner'
    AND e.status='approval_pending'
    AND e.approval_id IS NULL
    AND e.workload_id=NEW.requester_principal_id
    AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=NEW.approver_user_id)
    AND t.status='running'
    AND t.current_lease_id=e.lease_id
    AND t.resource_type=e.resource_type
    AND t.resource_id=e.resource_id
    AND t.operation=e.operation
    AND t.policy_version=e.policy_version
    AND (t.deadline_epoch_seconds IS NULL OR t.deadline_epoch_seconds>=e.expires_at_epoch_seconds)
    AND t.assigned_agent_id IS NOT NULL
    AND t.tenant_id IS NOT NULL
    AND t.required_capability_id IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;

-- Exact active execution lease and claimed dispatch binding.
CREATE TRIGGER trg_agent_approval_owner_execution_lease_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_task_leases l ON l.lease_id=e.lease_id
  JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
  WHERE e.effect_sha256=NEW.effect_sha256
    AND e.policy_version=NEW.policy_version
    AND e.approval_class='owner'
    AND e.status='approval_pending'
    AND e.approval_id IS NULL
    AND t.status='running'
    AND t.current_lease_id=e.lease_id
    AND l.task_id=t.task_id
    AND l.dispatch_id=d.dispatch_id
    AND l.workload_id=e.workload_id
    AND l.released_at_epoch_seconds IS NULL
    AND l.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
    AND d.task_id=t.task_id
    AND d.status='claimed'
    AND d.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;
