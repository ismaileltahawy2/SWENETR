-- Replace the legacy combined guard for databases that already applied 0218
-- before the bounded-guard correction. Fresh databases already have these
-- guards from 0218; this migration recreates the same definitions safely.
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_context_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_no_approval_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_approval_guard;

CREATE TRIGGER trg_agent_effect_attempt_context_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NEW.status<>'started'
  OR NEW.started_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_task_leases l ON l.lease_id=e.lease_id
    JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
    JOIN agent_workload_identities w ON w.workload_id=e.workload_id
    JOIN agent_registry a ON a.agent_id=w.agent_id
    JOIN agent_capability_grants g ON g.grant_id=e.grant_id
    JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
    JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
    WHERE e.effect_id=NEW.effect_id AND e.status='executing'
      AND e.workload_id=NEW.workload_id AND e.lease_id=NEW.lease_id
      AND e.effect_sha256=NEW.effect_sha256 AND e.payload_sha256=NEW.payload_sha256
      AND e.expires_at_epoch_seconds>NEW.started_at_epoch_seconds
      AND e.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND t.status='running' AND t.current_lease_id=e.lease_id
      AND t.execution_started_at_epoch_seconds IS NOT NULL
      AND t.assigned_agent_id=w.agent_id AND t.tenant_id=g.tenant_id
      AND t.required_capability_id=g.capability_id
      AND l.task_id=t.task_id AND l.dispatch_id=d.dispatch_id
      AND l.workload_id=e.workload_id AND l.lease_generation=NEW.lease_generation
      AND l.released_at_epoch_seconds IS NULL
      AND l.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND d.task_id=t.task_id AND d.status='claimed'
      AND d.workload_id=e.workload_id AND d.grant_id=e.grant_id
      AND d.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND w.status='active' AND w.not_before_epoch_seconds<=NEW.started_at_epoch_seconds
      AND w.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND a.lifecycle_state='active'
      AND g.workload_id=e.workload_id AND g.status='active'
      AND g.not_before_epoch_seconds<=NEW.started_at_epoch_seconds
      AND g.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND g.resource_type=e.resource_type AND g.resource_id=e.resource_id
      AND g.operation=e.operation AND g.policy_version=e.policy_version
      AND c.status='active' AND c.approval_class=e.approval_class
      AND e.approval_class IN ('none','human','owner')
      AND p.decision='allow' AND p.workload_id=e.workload_id
      AND p.grant_id=e.grant_id AND p.tenant_id=t.tenant_id
      AND p.capability_id=t.required_capability_id
      AND p.resource_type=e.resource_type AND p.resource_id=e.resource_id
      AND p.operation=e.operation AND p.policy_version=e.policy_version
      AND p.created_at_epoch_seconds<=NEW.started_at_epoch_seconds
      AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER))
  )
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current execution context');
END;

CREATE TRIGGER trg_agent_effect_attempt_no_approval_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
    SELECT 1 FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id AND e.approval_class='none'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_effect_no_approval_authorizations authorization
      ON authorization.effect_id=e.effect_id
    WHERE e.effect_id=NEW.effect_id AND e.status='executing'
      AND e.approval_class='none' AND e.approval_id IS NULL
      AND authorization.workload_id=e.workload_id
      AND authorization.lease_id=e.lease_id
      AND authorization.lease_generation=NEW.lease_generation
      AND authorization.effect_sha256=e.effect_sha256
      AND authorization.payload_sha256=e.payload_sha256
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval execution attempt requires exact immutable authorization evidence');
END;

CREATE TRIGGER trg_agent_effect_attempt_approval_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
    SELECT 1 FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id AND e.approval_class IN ('human','owner')
  )
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    LEFT JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
    LEFT JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=approval.reviewer_grant_id
    WHERE e.effect_id=NEW.effect_id AND e.status='executing'
      AND e.approval_class IN ('human','owner')
      AND approval.decision='approved'
      AND approval.effect_sha256=e.effect_sha256
      AND approval.policy_version=e.policy_version
      AND approval.authority_class=e.approval_class
      AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND NOT EXISTS (
        SELECT 1 FROM agent_approval_events revoked
        WHERE revoked.approval_id=approval.approval_id
          AND revoked.event_type='revoked'
      )
      AND (
        (e.approval_class='owner' AND approval.reviewer_grant_id IS NULL)
        OR
        (e.approval_class='human' AND reviewer.grant_id IS NOT NULL
          AND reviewer.status='active'
          AND reviewer.not_before_epoch_seconds<=NEW.started_at_epoch_seconds
          AND reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
          AND reviewer.tenant_id=t.tenant_id
          AND reviewer.capability_id=t.required_capability_id
          AND reviewer.resource_type=e.resource_type
          AND reviewer.resource_id=e.resource_id
          AND reviewer.operation=e.operation
          AND reviewer.policy_version=e.policy_version
          AND NOT EXISTS (
            SELECT 1 FROM agent_reviewer_grant_events revoked
            WHERE revoked.grant_id=reviewer.grant_id
              AND revoked.event_type='revoked'
          ))
      )
  )
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires current exact owner or human approval');
END;
