-- D1-compatible owner and tenant-human approval proofs.
-- Owner checks remain in the independently bounded live-owner guards created
-- by the preceding 0326 migration. Human checks are split by authority source
-- so no single trigger compiles the full multi-table expression tree.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority_owner;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority_human;
DROP TRIGGER IF EXISTS trg_agent_approval_owner_authority_shape_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_human_effect_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_human_grant_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_human_reviewer_grant_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_human_lease_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_human_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_human_policy_guard;

-- Owner approvals must not carry a tenant reviewer grant. The preceding
-- live-owner guards enforce the exact effect, execution, workload, grant and
-- policy proof independently.
CREATE TRIGGER trg_agent_approval_owner_authority_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner' AND NEW.reviewer_grant_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'owner approval cannot use a tenant reviewer grant');
END;

-- Shared scalar envelope and exact effect/task/mission binding for human approvals.
CREATE TRIGGER trg_agent_approval_human_effect_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND (
    NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    OR NEW.reviewer_grant_id IS NULL
    OR NEW.authority_evidence_sha256 IS NOT NULL
    OR NOT EXISTS (
      SELECT 1
      FROM agent_effect_intents e
      JOIN agent_tasks t ON t.task_id=e.task_id
      JOIN agent_missions m ON m.mission_id=t.mission_id
      WHERE e.effect_sha256=NEW.effect_sha256
        AND e.policy_version=NEW.policy_version
        AND e.approval_class='human'
        AND e.status='approval_pending'
        AND e.approval_id IS NULL
        AND e.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
        AND e.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
        AND NEW.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND NEW.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
        AND NEW.requester_principal_type='agent'
        AND NEW.requester_principal_id=e.workload_id
        AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=NEW.approver_user_id)
        AND t.status='running'
        AND t.current_lease_id=e.lease_id
        AND t.resource_type=e.resource_type
        AND t.resource_id=e.resource_id
        AND t.operation=e.operation
        AND t.policy_version=e.policy_version
        AND (t.deadline_epoch_seconds IS NULL OR t.deadline_epoch_seconds>=e.expires_at_epoch_seconds)
    )
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact tenant reviewer authority');
END;

-- Human approval must bind the effect to the same live lease and claimed dispatch.
CREATE TRIGGER trg_agent_approval_human_lease_dispatch_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_task_leases l ON l.lease_id=e.lease_id
  JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
  WHERE e.effect_sha256=NEW.effect_sha256
    AND e.policy_version=NEW.policy_version
    AND e.approval_class='human'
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
  SELECT RAISE(ABORT,'approval requires a live exact tenant reviewer authority');
END;

-- Human approval requires the effect's active workload and registered agent.
CREATE TRIGGER trg_agent_approval_human_workload_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_workload_identities w ON w.workload_id=e.workload_id
  JOIN agent_registry a ON a.agent_id=w.agent_id
  WHERE e.effect_sha256=NEW.effect_sha256
    AND e.policy_version=NEW.policy_version
    AND e.approval_class='human'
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
  SELECT RAISE(ABORT,'approval requires a live exact tenant reviewer authority');
END;

-- Human approval requires the exact active capability grant and definition.
CREATE TRIGGER trg_agent_approval_human_grant_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_capability_grants g ON g.grant_id=e.grant_id
  JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
  WHERE e.effect_sha256=NEW.effect_sha256
    AND e.policy_version=NEW.policy_version
    AND e.approval_class='human'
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
    AND c.approval_class='human'
)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact tenant reviewer authority');
END;

-- Human approval requires the exact persisted allow decision.
CREATE TRIGGER trg_agent_approval_human_policy_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
  WHERE e.effect_sha256=NEW.effect_sha256
    AND e.policy_version=NEW.policy_version
    AND e.approval_class='human'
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
  SELECT RAISE(ABORT,'approval requires a live exact tenant reviewer authority');
END;

-- The reviewer grant is bound to this user, tenant, capability and exact scope.
CREATE TRIGGER trg_agent_approval_human_reviewer_grant_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_reviewer_grants rg ON rg.grant_id=NEW.reviewer_grant_id
  WHERE e.effect_sha256=NEW.effect_sha256
    AND e.policy_version=NEW.policy_version
    AND e.approval_class='human'
    AND e.status='approval_pending'
    AND e.approval_id IS NULL
    AND NEW.approver_user_id=rg.reviewer_user_id
    AND rg.status='active'
    AND rg.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND rg.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
    AND rg.tenant_id=t.tenant_id
    AND rg.capability_id=t.required_capability_id
    AND rg.resource_type=e.resource_type
    AND rg.resource_id=e.resource_id
    AND rg.operation=e.operation
    AND rg.policy_version=e.policy_version
)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact tenant reviewer authority');
END;
