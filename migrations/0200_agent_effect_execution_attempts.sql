-- One-shot execution start records. This migration does not connect or invoke adapters.
-- An execution attempt is created atomically with authorized -> executing.
CREATE TABLE agent_effect_execution_attempts (
  attempt_id TEXT PRIMARY KEY,
  effect_id TEXT NOT NULL UNIQUE REFERENCES agent_effect_intents(effect_id),
  workload_id TEXT NOT NULL REFERENCES agent_workload_identities(workload_id),
  lease_id TEXT NOT NULL REFERENCES agent_task_leases(lease_id),
  lease_generation INTEGER NOT NULL CHECK(lease_generation>=1),
  effect_sha256 TEXT NOT NULL CHECK(length(effect_sha256)=64 AND effect_sha256 NOT GLOB '*[^0-9a-f]*'),
  payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  status TEXT NOT NULL CHECK(status IN ('started','outcome_unknown','committed')),
  started_at_epoch_seconds INTEGER NOT NULL CHECK(started_at_epoch_seconds>=0),
  finished_at_epoch_seconds INTEGER,
  committed_external_reference TEXT,
  outcome_sha256 TEXT CHECK(outcome_sha256 IS NULL OR
    (length(outcome_sha256)=64 AND outcome_sha256 NOT GLOB '*[^0-9a-f]*')),
  CHECK((status='started' AND finished_at_epoch_seconds IS NULL
      AND committed_external_reference IS NULL AND outcome_sha256 IS NULL)
    OR (status='outcome_unknown' AND finished_at_epoch_seconds IS NOT NULL
      AND committed_external_reference IS NULL AND outcome_sha256 IS NOT NULL)
    OR (status='committed' AND finished_at_epoch_seconds IS NOT NULL
      AND committed_external_reference IS NOT NULL AND length(trim(committed_external_reference))>0
      AND outcome_sha256 IS NOT NULL))
);

CREATE INDEX idx_agent_effect_attempt_status
  ON agent_effect_execution_attempts(status,started_at_epoch_seconds);

-- D1-compatible insert authorization. Keep each authority domain in a
-- bounded trigger rather than compiling one deep multi-table expression tree.
-- D1 expression-depth repair: keep each execution-authority proof bounded.
-- The original insert guard joined every authority table and nested both
-- approval-revocation checks in one NOT EXISTS tree, exceeding D1's depth limit.
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_effect_task_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_lease_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_capability_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_policy_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_approval_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_approval_revocation_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_owner_reviewer_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_human_reviewer_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_human_reviewer_revocation_guard;

-- Attempt envelope.
CREATE TRIGGER trg_agent_effect_attempt_insert_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NEW.status<>'started'
  OR NEW.started_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

-- Exact executing effect and running task.
CREATE TRIGGER trg_agent_effect_attempt_effect_task_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
    AND e.workload_id=NEW.workload_id
    AND e.lease_id=NEW.lease_id
    AND e.effect_sha256=NEW.effect_sha256
    AND e.payload_sha256=NEW.payload_sha256
    AND e.expires_at_epoch_seconds>NEW.started_at_epoch_seconds
    AND e.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND t.status='running'
    AND t.current_lease_id=e.lease_id
    AND t.execution_started_at_epoch_seconds IS NOT NULL
    AND t.assigned_agent_id IS NOT NULL
    AND t.tenant_id IS NOT NULL
    AND t.required_capability_id IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

-- The same live lease and claimed dispatch must bind to the effect and attempt.
CREATE TRIGGER trg_agent_effect_attempt_lease_dispatch_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_task_leases l ON l.lease_id=e.lease_id
  JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
  WHERE e.effect_id=NEW.effect_id
    AND e.lease_id=NEW.lease_id
    AND l.task_id=e.task_id
    AND l.dispatch_id=d.dispatch_id
    AND l.workload_id=e.workload_id
    AND l.lease_generation=NEW.lease_generation
    AND l.released_at_epoch_seconds IS NULL
    AND l.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND d.task_id=e.task_id
    AND d.status='claimed'
    AND d.workload_id=e.workload_id
    AND d.grant_id=e.grant_id
    AND d.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

-- Workload identity and registered agent remain active.
CREATE TRIGGER trg_agent_effect_attempt_workload_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_workload_identities w ON w.workload_id=e.workload_id
  JOIN agent_registry a ON a.agent_id=w.agent_id
  WHERE e.effect_id=NEW.effect_id
    AND t.assigned_agent_id=w.agent_id
    AND w.status='active'
    AND w.not_before_epoch_seconds<=NEW.started_at_epoch_seconds
    AND w.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND a.lifecycle_state='active'
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

-- Exact active capability grant and definition.
CREATE TRIGGER trg_agent_effect_attempt_capability_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_capability_grants g ON g.grant_id=e.grant_id
  JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
  WHERE e.effect_id=NEW.effect_id
    AND g.workload_id=e.workload_id
    AND g.tenant_id=t.tenant_id
    AND g.capability_id=t.required_capability_id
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

-- Exact current allow decision for the same effect and task scope.
CREATE TRIGGER trg_agent_effect_attempt_policy_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
  WHERE e.effect_id=NEW.effect_id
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

-- Before migration 0218 every execution attempt requires an approved effect.
CREATE TRIGGER trg_agent_effect_attempt_approval_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
  WHERE e.effect_id=NEW.effect_id
    AND e.approval_class IN ('human','owner')
    AND approval.decision='approved'
    AND approval.effect_sha256=e.effect_sha256
    AND approval.policy_version=e.policy_version
    AND approval.authority_class=e.approval_class
    AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_approval_revocation_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
  JOIN agent_approval_events revoked ON revoked.approval_id=approval.approval_id
  WHERE e.effect_id=NEW.effect_id
    AND e.approval_class IN ('human','owner')
    AND revoked.event_type='revoked'
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_owner_reviewer_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
  WHERE e.effect_id=NEW.effect_id
    AND e.approval_class='owner'
    AND approval.reviewer_grant_id IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_human_reviewer_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
  SELECT 1 FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id AND e.approval_class='human'
)
AND NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
  JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=approval.reviewer_grant_id
  WHERE e.effect_id=NEW.effect_id
    AND e.approval_class='human'
    AND reviewer.status='active'
    AND reviewer.not_before_epoch_seconds<=NEW.started_at_epoch_seconds
    AND reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
    AND reviewer.tenant_id=t.tenant_id
    AND reviewer.capability_id=t.required_capability_id
    AND reviewer.resource_type=e.resource_type
    AND reviewer.resource_id=e.resource_id
    AND reviewer.operation=e.operation
    AND reviewer.policy_version=e.policy_version
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_human_reviewer_revocation_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
  JOIN agent_reviewer_grant_events revoked ON revoked.grant_id=approval.reviewer_grant_id
  WHERE e.effect_id=NEW.effect_id
    AND e.approval_class='human'
    AND revoked.event_type='revoked'
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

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

CREATE TRIGGER trg_agent_effect_attempt_insert_approval_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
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
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_owner_authority_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
    AND e.approval_class='owner'
    AND approval.reviewer_grant_id IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_human_reviewer_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
  SELECT 1 FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id AND e.approval_class='human'
)
AND NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_approval_records approval ON approval.approval_id=e.approval_id
  JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=approval.reviewer_grant_id
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
    AND e.approval_class='human'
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
    )
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_update_guard
BEFORE UPDATE ON agent_effect_execution_attempts
WHEN NEW.attempt_id IS NOT OLD.attempt_id
  OR NEW.effect_id IS NOT OLD.effect_id
  OR NEW.workload_id IS NOT OLD.workload_id
  OR NEW.lease_id IS NOT OLD.lease_id
  OR NEW.lease_generation IS NOT OLD.lease_generation
  OR NEW.effect_sha256 IS NOT OLD.effect_sha256
  OR NEW.payload_sha256 IS NOT OLD.payload_sha256
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.started_at_epoch_seconds IS NOT OLD.started_at_epoch_seconds
  OR (NEW.finished_at_epoch_seconds IS NOT NULL
    AND NEW.finished_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER))
  OR NOT (
    (OLD.status='started' AND NEW.status='outcome_unknown'
      AND NEW.finished_at_epoch_seconds IS NOT NULL
      AND NEW.committed_external_reference IS NULL AND NEW.outcome_sha256 IS NOT NULL)
    OR
    (OLD.status IN ('started','outcome_unknown') AND NEW.status='committed'
      AND NEW.finished_at_epoch_seconds IS NOT NULL
      AND NEW.committed_external_reference IS NOT NULL AND length(trim(NEW.committed_external_reference))>0
      AND NEW.outcome_sha256 IS NOT NULL)
  )
BEGIN
  SELECT RAISE(ABORT,'execution attempt is immutable except evidence-backed terminal outcome transitions');
END;

CREATE TRIGGER trg_agent_effect_attempt_no_delete
BEFORE DELETE ON agent_effect_execution_attempts
BEGIN
  SELECT RAISE(ABORT,'execution attempts are retained as audit evidence');
END;
