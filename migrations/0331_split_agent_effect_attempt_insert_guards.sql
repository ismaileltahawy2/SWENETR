-- Retire the legacy combined guard for databases that already applied 0218.
-- The execution-context proof is installed as a temporary fail-closed bridge;
-- migration 0335 replaces it with D1-depth-bounded independent guards.
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_context_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_no_approval_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_approval_guard;

-- Keep a fail-closed bridge until migration 0335 installs every bounded
-- execution-context guard. This avoids compiling the oversized legacy proof
-- on D1 during lexical migration replay.
CREATE TRIGGER trg_agent_effect_attempt_context_guard
BEFORE INSERT ON agent_effect_execution_attempts
BEGIN
  SELECT RAISE(ABORT,'execution attempt context guards are being upgraded; retry after migration 0335');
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
