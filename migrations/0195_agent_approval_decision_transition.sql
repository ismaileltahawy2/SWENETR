-- Canonical single-decision-per-effect invariant.
CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_approval_one_decision_per_effect
  ON agent_approval_records(effect_sha256);

-- D1 expression-depth repair for the owner-approval authority proof.
-- Migration 0195 encoded every authority relationship in one NOT EXISTS tree.
-- Keep the same fail-closed predicates, but evaluate independent proofs in
-- separate BEFORE INSERT triggers so D1 never has to compile the combined tree.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_effect_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_task_mission_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_execution_lease_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_effect_task_lease_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_effect_task_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_lease_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_grant_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_policy_guard;

-- Scalar envelope and requester identity.
CREATE TRIGGER trg_agent_approval_requires_live_owner_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND (
    NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
    OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
    OR NEW.requester_principal_type<>'agent'
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;

-- Exact pending owner effect and its immutable expiry/requester binding.
CREATE TRIGGER trg_agent_approval_owner_effect_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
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

-- Task and mission must still be live, exact, and not self-approved by the
-- original user requester.
CREATE TRIGGER trg_agent_approval_owner_task_mission_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_missions m ON m.mission_id=t.mission_id
    WHERE e.effect_sha256=NEW.effect_sha256
      AND e.policy_version=NEW.policy_version
      AND e.approval_class='owner'
      AND e.status='approval_pending'
      AND e.approval_id IS NULL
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

-- The effect must retain its exact live execution lease and claimed dispatch.
CREATE TRIGGER trg_agent_approval_owner_lease_dispatch_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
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

-- The workload must still belong to the assigned agent and active registry
-- identity for the full approval decision time.
CREATE TRIGGER trg_agent_approval_owner_workload_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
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
    AND w.agent_id=t.assigned_agent_id
    AND w.status='active'
    AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND w.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
    AND a.lifecycle_state='active'
)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;

-- The exact owner capability grant and its active definition must remain
-- valid for the same workload, tenant, resource, operation and policy.
CREATE TRIGGER trg_agent_approval_owner_grant_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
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
    AND g.tenant_id=t.tenant_id
    AND g.capability_id=t.required_capability_id
    AND g.status='active'
    AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
    AND g.resource_type=e.resource_type
    AND g.resource_id=e.resource_id
    AND g.operation=e.operation
    AND g.policy_version=e.policy_version
    AND c.status='active'
    AND c.approval_class='owner'
)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;

-- The policy decision must be an exact, current allow for the same effect,
-- workload, grant, tenant, capability and resource operation.
CREATE TRIGGER trg_agent_approval_owner_policy_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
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
    AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>NEW.created_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;

CREATE TRIGGER trg_agent_approval_decision_transitions_effect
AFTER INSERT ON agent_approval_records
BEGIN
  UPDATE agent_effect_intents
  SET status=CASE WHEN NEW.decision='approved' THEN 'authorized' ELSE 'rejected' END,
      approval_id=CASE WHEN NEW.decision='approved' THEN NEW.approval_id ELSE NULL END
  WHERE effect_sha256=NEW.effect_sha256
    AND policy_version=NEW.policy_version
    AND approval_class=NEW.authority_class
    AND status='approval_pending'
    AND approval_id IS NULL;
END;
