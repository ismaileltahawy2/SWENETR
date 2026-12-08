-- Forward-only D1 expression-depth repair for execution-attempt insertion.
-- The 0200 source now starts with these bounded guards for fresh databases.
-- This migration applies the same complete authorization decomposition to databases
-- that already recorded 0200, preserving effect, task, lease, workload, grant,
-- policy, identity, digest and lifetime checks.

DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_effect_identity_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_digest_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_lifetime_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_task_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_lease_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_grant_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_policy_guard;

CREATE TRIGGER trg_agent_effect_attempt_insert_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NEW.status<>'started'
  OR NEW.started_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_effect_identity_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
    AND e.workload_id=NEW.workload_id
    AND e.lease_id=NEW.lease_id
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_digest_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id
    AND e.effect_sha256=NEW.effect_sha256
    AND e.payload_sha256=NEW.payload_sha256
    AND e.approval_class IN ('none','human','owner')
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_lifetime_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id
    AND e.expires_at_epoch_seconds>NEW.started_at_epoch_seconds
    AND e.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

-- Restore the relational authority checks removed with the old monolithic guard.
CREATE TRIGGER trg_agent_effect_attempt_insert_task_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
    AND e.workload_id=NEW.workload_id
    AND e.lease_id=NEW.lease_id
    AND t.status='running'
    AND t.current_lease_id=e.lease_id
    AND t.execution_started_at_epoch_seconds IS NOT NULL
    AND t.tenant_id IS NOT NULL
    AND t.required_capability_id IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_lease_dispatch_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_task_leases l ON l.lease_id=e.lease_id
  JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
    AND t.task_id=e.task_id
    AND t.current_lease_id=e.lease_id
    AND l.task_id=t.task_id
    AND l.dispatch_id=d.dispatch_id
    AND l.workload_id=e.workload_id
    AND l.lease_generation=NEW.lease_generation
    AND l.released_at_epoch_seconds IS NULL
    AND l.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND d.task_id=t.task_id
    AND d.status='claimed'
    AND d.workload_id=e.workload_id
    AND d.grant_id=e.grant_id
    AND d.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_workload_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_workload_identities w ON w.workload_id=e.workload_id
  JOIN agent_registry a ON a.agent_id=w.agent_id
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
    AND t.assigned_agent_id=w.agent_id
    AND w.status='active'
    AND w.not_before_epoch_seconds<=NEW.started_at_epoch_seconds
    AND w.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND a.lifecycle_state='active'
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_grant_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_capability_grants g ON g.grant_id=e.grant_id
  JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
    AND g.workload_id=e.workload_id
    AND g.tenant_id=t.tenant_id
    AND t.required_capability_id=g.capability_id
    AND g.status='active'
    AND g.not_before_epoch_seconds<=NEW.started_at_epoch_seconds
    AND g.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND g.resource_type=e.resource_type
    AND g.resource_id=e.resource_id
    AND g.operation=e.operation
    AND g.policy_version=e.policy_version
    AND c.status='active'
    AND c.approval_class=e.approval_class
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_policy_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
    AND p.decision='allow'
    AND p.workload_id=e.workload_id
    AND p.grant_id=e.grant_id
    AND p.tenant_id=t.tenant_id
    AND p.capability_id=t.required_capability_id
    AND p.resource_type=e.resource_type
    AND p.resource_id=e.resource_id
    AND p.operation=e.operation
    AND p.policy_version=e.policy_version
    AND p.created_at_epoch_seconds<=NEW.started_at_epoch_seconds
    AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER))
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;
