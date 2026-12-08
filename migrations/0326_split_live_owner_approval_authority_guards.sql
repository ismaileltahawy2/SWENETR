-- D1 compatibility repair: split the owner-approval proof into independent
-- bounded guards. The original single trigger joined effect, task, mission,
-- lease, dispatch, workload, agent, grant, capability and policy in one
-- NOT EXISTS expression. D1's SQLite compiler exceeded expression depth 100.
-- Each guard below preserves one part of that same exact authorization proof;
-- an approval is inserted only when every guard independently succeeds.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;
DROP TRIGGER IF EXISTS trg_agent_approval_live_owner_effect_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_live_owner_lease_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_live_owner_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_live_owner_grant_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_live_owner_policy_guard;

-- Scalar envelope and exact effect/task/mission binding.
CREATE TRIGGER trg_agent_approval_live_owner_effect_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class<>'owner'
  OR NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
  OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
  OR NEW.requester_principal_type<>'agent'
  OR NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_missions m ON m.mission_id=t.mission_id
    WHERE e.effect_sha256=NEW.effect_sha256
      AND e.policy_version=NEW.policy_version
      AND e.approval_class='owner'
      AND e.status='approval_pending'
      AND e.approval_id IS NULL
      AND e.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
      AND e.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
      AND NEW.requester_principal_id=e.workload_id
      AND NOT (m.requester_principal_type='user'
        AND m.requester_principal_id=NEW.approver_user_id)
      AND t.status='running'
      AND t.current_lease_id=e.lease_id
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;

-- The effect's lease and dispatch must be the same live execution boundary.
CREATE TRIGGER trg_agent_approval_live_owner_lease_dispatch_guard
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

-- The workload must belong to the assigned active agent and be live.
CREATE TRIGGER trg_agent_approval_live_owner_workload_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_workload_identities w ON w.workload_id=e.workload_id
  JOIN agent_registry a ON a.agent_id=w.agent_id
  WHERE e.effect_sha256=NEW.effect_sha256
    AND e.policy_version=NEW.policy_version
    AND e.approval_class='owner'
    AND e.status='approval_pending'
    AND e.approval_id IS NULL
    AND t.status='running'
    AND t.current_lease_id=e.lease_id
    AND w.agent_id=t.assigned_agent_id
    AND w.status='active'
    AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND w.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
    AND a.lifecycle_state='active'
)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;

-- The exact owner capability grant and capability definition must be active.
CREATE TRIGGER trg_agent_approval_live_owner_grant_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_capability_grants g ON g.grant_id=e.grant_id
  JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
  WHERE e.effect_sha256=NEW.effect_sha256
    AND e.policy_version=NEW.policy_version
    AND e.approval_class='owner'
    AND e.status='approval_pending'
    AND e.approval_id IS NULL
    AND g.workload_id=e.workload_id
    AND g.status='active'
    AND g.tenant_id=t.tenant_id
    AND g.capability_id=t.required_capability_id
    AND g.resource_type=e.resource_type
    AND g.resource_id=e.resource_id
    AND g.operation=e.operation
    AND g.policy_version=e.policy_version
    AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
    AND c.status='active'
    AND c.approval_class='owner'
)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;

-- The persisted allow decision must match the same workload, grant and scope.
CREATE TRIGGER trg_agent_approval_live_owner_policy_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
  WHERE e.effect_sha256=NEW.effect_sha256
    AND e.policy_version=NEW.policy_version
    AND e.approval_class='owner'
    AND e.status='approval_pending'
    AND e.approval_id IS NULL
    AND p.decision='allow'
    AND p.workload_id=e.workload_id
    AND p.grant_id=e.grant_id
    AND p.tenant_id=t.tenant_id
    AND p.capability_id=t.required_capability_id
    AND p.resource_type=e.resource_type
    AND p.resource_id=e.resource_id
    AND p.operation=e.operation
    AND p.policy_version=e.policy_version
    AND p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
    AND (p.expires_at_epoch_seconds IS NULL
      OR p.expires_at_epoch_seconds>NEW.created_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;
