-- Forward-only repair: bind each approval authority path to one exact effect row.
-- Migration 0326 split the shared approval guard into independent owner checks.
-- effect_sha256 is not unique on agent_effect_intents, so those guards could
-- match different rows with the same digest/policy and combine unrelated facts.
--
-- Migration 0198 defines two authority paths (owner and tenant-scoped human
-- reviewer) and two matching AFTER INSERT transitions. Preserve both paths:
-- each BEFORE INSERT proof below is separately correlated to one effect row.
-- Row-value comparisons keep each predicate tree bounded for D1 SQLite.
--
-- Keep 0198's owner and human AFTER INSERT transition triggers unchanged.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_effect_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_grant_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_lease_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_policy_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_shape_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_human_reviewer_authority;

CREATE TRIGGER trg_agent_approval_requires_live_owner_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND (
    NEW.reviewer_grant_id IS NOT NULL
    OR NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
    OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
    OR NEW.requester_principal_type<>'agent'
    OR NOT EXISTS (
      SELECT 1
      FROM agent_effect_intents e
      JOIN agent_tasks t ON t.task_id=e.task_id
      JOIN agent_missions m ON m.mission_id=t.mission_id
      JOIN agent_task_leases l ON l.lease_id=e.lease_id
      JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
      JOIN agent_workload_identities w ON w.workload_id=e.workload_id
      JOIN agent_registry a ON a.agent_id=w.agent_id
      JOIN agent_capability_grants g ON g.grant_id=e.grant_id
      JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
      JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
      WHERE (e.effect_sha256,e.policy_version,e.approval_class,e.status)
          = (NEW.effect_sha256,NEW.policy_version,'owner','approval_pending')
        AND e.approval_id IS NULL
        AND e.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
        AND e.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
        AND NEW.requester_principal_id=e.workload_id
        AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=NEW.approver_user_id)
        AND (t.status,t.current_lease_id,t.assigned_agent_id,t.tenant_id,t.required_capability_id)
          = ('running',e.lease_id,w.agent_id,g.tenant_id,g.capability_id)
        AND (l.task_id,l.dispatch_id,l.workload_id)
          = (t.task_id,d.dispatch_id,e.workload_id)
        AND l.released_at_epoch_seconds IS NULL
        AND l.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND (d.task_id,d.status)=(t.task_id,'claimed')
        AND d.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND (w.agent_id,w.status)=(t.assigned_agent_id,'active')
        AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
        AND w.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND a.lifecycle_state='active'
        AND (g.workload_id,g.status,g.resource_type,g.resource_id,g.operation,g.policy_version)
          = (e.workload_id,'active',e.resource_type,e.resource_id,e.operation,e.policy_version)
        AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
        AND g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND (c.status,c.approval_class)=('active','owner')
        AND (p.decision,p.workload_id,p.grant_id,p.tenant_id,p.capability_id,p.resource_type,p.resource_id,p.operation,p.policy_version)
          = ('allow',e.workload_id,e.grant_id,t.tenant_id,t.required_capability_id,e.resource_type,e.resource_id,e.operation,e.policy_version)
        AND p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
        AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>NEW.created_at_epoch_seconds)
    )
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner authority');
END;

CREATE TRIGGER trg_agent_approval_requires_live_human_reviewer_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND (
    NEW.reviewer_grant_id IS NULL
    OR NEW.authority_evidence_sha256 IS NOT NULL
    OR NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
    OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
    OR NEW.requester_principal_type<>'agent'
    OR NOT EXISTS (
      SELECT 1
      FROM agent_effect_intents e
      JOIN agent_tasks t ON t.task_id=e.task_id
      JOIN agent_missions m ON m.mission_id=t.mission_id
      JOIN agent_task_leases l ON l.lease_id=e.lease_id
      JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
      JOIN agent_workload_identities w ON w.workload_id=e.workload_id
      JOIN agent_registry a ON a.agent_id=w.agent_id
      JOIN agent_capability_grants g ON g.grant_id=e.grant_id
      JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
      JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
      JOIN agent_reviewer_grants rg ON rg.grant_id=NEW.reviewer_grant_id
      WHERE (e.effect_sha256,e.policy_version,e.approval_class,e.status)
          = (NEW.effect_sha256,NEW.policy_version,'human','approval_pending')
        AND e.approval_id IS NULL
        AND e.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
        AND e.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
        AND NEW.requester_principal_id=e.workload_id
        AND NEW.approver_user_id=rg.reviewer_user_id
        AND rg.status='active'
        AND rg.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
        AND rg.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
        AND (rg.tenant_id,rg.capability_id,rg.resource_type,rg.resource_id,rg.operation,rg.policy_version)
          = (t.tenant_id,t.required_capability_id,e.resource_type,e.resource_id,e.operation,e.policy_version)
        AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=NEW.approver_user_id)
        AND (t.status,t.current_lease_id,t.assigned_agent_id,t.tenant_id,t.required_capability_id)
          = ('running',e.lease_id,w.agent_id,g.tenant_id,g.capability_id)
        AND (l.task_id,l.dispatch_id,l.workload_id)
          = (t.task_id,d.dispatch_id,e.workload_id)
        AND l.released_at_epoch_seconds IS NULL
        AND l.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND (d.task_id,d.status)=(t.task_id,'claimed')
        AND d.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND (w.agent_id,w.status)=(t.assigned_agent_id,'active')
        AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
        AND w.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND a.lifecycle_state='active'
        AND (g.workload_id,g.status,g.resource_type,g.resource_id,g.operation,g.policy_version)
          = (e.workload_id,'active',e.resource_type,e.resource_id,e.operation,e.policy_version)
        AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
        AND g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND (c.status,c.approval_class)=('active','human')
        AND (p.decision,p.workload_id,p.grant_id,p.tenant_id,p.capability_id,p.resource_type,p.resource_id,p.operation,p.policy_version)
          = ('allow',e.workload_id,e.grant_id,t.tenant_id,t.required_capability_id,e.resource_type,e.resource_id,e.operation,e.policy_version)
        AND p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
        AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>NEW.created_at_epoch_seconds)
    )
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact tenant reviewer authority');
END;
