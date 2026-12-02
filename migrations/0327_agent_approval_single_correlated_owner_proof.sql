-- Forward-only repair: all owner-approval facts must belong to one exact effect row.
-- Migration 0326 split the large predicate into separate BEFORE INSERT guards.
-- effect_sha256 is intentionally not UNIQUE on agent_effect_intents, so those
-- guards could each match a different row with the same digest and policy.
-- Restore one correlated EXISTS proof while using row-value comparisons to
-- keep the expression tree below D1's SQLite depth limit.
--
-- Keep 0195's unique approval index and AFTER INSERT decision-transition trigger.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_effect_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_grant_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_lease_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_policy_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_shape_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;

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
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect and current authority');
END;
