-- Forward-only D1 expression-depth repair for effect-intent update authority.
-- The 0218 source now creates these bounded guards for fresh databases. This
-- migration replaces the former monolithic update guard on databases that
-- already recorded 0218, preserving every original state and authority check.

-- The immutable/state-transition guard is deliberately independent of live
-- authority lookups so D1 never compiles the complete execution proof as one tree.
DROP TRIGGER IF EXISTS trg_agent_effect_intent_update_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_approval_id_transition_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_approval_id_record_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_authorized_approval_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_authorized_no_approval_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_executing_approval_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_approval_revocation_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_executing_lifetime_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_executing_task_lease_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_executing_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_executing_capability_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_executing_policy_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_committed_outcome_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_committed_reference_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_intent_outcome_hash_guard;

-- Immutable effect identity and the original finite state-transition graph.
CREATE TRIGGER trg_agent_effect_intent_update_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.effect_id IS NOT OLD.effect_id
  OR NEW.task_id IS NOT OLD.task_id
  OR NEW.dispatch_id IS NOT OLD.dispatch_id
  OR NEW.lease_id IS NOT OLD.lease_id
  OR NEW.workload_id IS NOT OLD.workload_id
  OR NEW.grant_id IS NOT OLD.grant_id
  OR NEW.policy_decision_id IS NOT OLD.policy_decision_id
  OR NEW.effect_type IS NOT OLD.effect_type
  OR NEW.resource_type IS NOT OLD.resource_type
  OR NEW.resource_id IS NOT OLD.resource_id
  OR NEW.operation IS NOT OLD.operation
  OR NEW.policy_version IS NOT OLD.policy_version
  OR NEW.approval_class IS NOT OLD.approval_class
  OR NEW.payload_json IS NOT OLD.payload_json
  OR NEW.payload_sha256 IS NOT OLD.payload_sha256
  OR NEW.effect_sha256 IS NOT OLD.effect_sha256
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.created_at_epoch_seconds IS NOT OLD.created_at_epoch_seconds
  OR NEW.expires_at_epoch_seconds IS NOT OLD.expires_at_epoch_seconds
  OR NOT (
    (OLD.status='prepared' AND NEW.status='rejected')
    OR (OLD.status='prepared' AND NEW.status='authorized'
      AND OLD.approval_class='none' AND NEW.approval_class='none'
      AND OLD.approval_id IS NULL AND NEW.approval_id IS NULL)
    OR (OLD.status='approval_pending' AND NEW.status='rejected')
    OR (OLD.status='authorized' AND NEW.status IN ('executing','rejected'))
    OR (OLD.status='executing' AND NEW.status IN ('committed','rejected','outcome_unknown'))
    OR (OLD.status='outcome_unknown' AND NEW.status IN ('committed','rejected'))
  )
BEGIN
  SELECT RAISE(ABORT,'effect intent is immutable except for valid approval and outcome transitions');
END;

-- Approval identifiers can only be attached during the exact pending-to-authorized transition.
CREATE TRIGGER trg_agent_effect_intent_approval_id_transition_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.approval_id IS NOT OLD.approval_id
  AND NOT (
    OLD.approval_id IS NULL
    AND NEW.approval_id IS NOT NULL
    AND OLD.status='approval_pending'
    AND NEW.status='authorized'
  )
BEGIN
  SELECT RAISE(ABORT,'effect intent approval binding transition is invalid');
END;

CREATE TRIGGER trg_agent_effect_intent_approval_id_record_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.approval_id IS NOT OLD.approval_id
  AND NOT EXISTS (
    SELECT 1 FROM agent_approval_records approval
    WHERE approval.approval_id=NEW.approval_id
      AND approval.decision='approved'
      AND approval.effect_sha256=NEW.effect_sha256
      AND approval.policy_version=NEW.policy_version
      AND approval.authority_class=NEW.approval_class
      AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  )
BEGIN
  SELECT RAISE(ABORT,'effect intent approval binding requires the exact live approval');
END;

-- Authorized owner/human effects require the exact live approved record.
CREATE TRIGGER trg_agent_effect_intent_authorized_approval_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status='authorized'
  AND NEW.approval_class<>'none'
  AND (
    NEW.approval_id IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM agent_approval_records approval
      WHERE approval.approval_id=NEW.approval_id
        AND approval.decision='approved'
        AND approval.effect_sha256=NEW.effect_sha256
        AND approval.policy_version=NEW.policy_version
        AND approval.authority_class=NEW.approval_class
        AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    )
  )
BEGIN
  SELECT RAISE(ABORT,'authorized effect requires the exact live approval');
END;

CREATE TRIGGER trg_agent_effect_intent_authorized_no_approval_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status='authorized'
  AND NEW.approval_class='none'
  AND NEW.approval_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'no-approval effect cannot carry an approval identifier');
END;

-- Revoked approvals cannot authorize pending, authorized or executing effects.
CREATE TRIGGER trg_agent_effect_intent_approval_revocation_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status IN ('authorized','executing')
  AND NEW.approval_class<>'none'
  AND EXISTS (
    SELECT 1 FROM agent_approval_events revoked
    WHERE revoked.approval_id=NEW.approval_id
      AND revoked.event_type='revoked'
  )
BEGIN
  SELECT RAISE(ABORT,'revoked approval cannot authorize an effect');
END;

CREATE TRIGGER trg_agent_effect_intent_executing_approval_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status='executing'
  AND NEW.approval_class<>'none'
  AND NOT EXISTS (
    SELECT 1 FROM agent_approval_records approval
    WHERE approval.approval_id=NEW.approval_id
      AND approval.decision='approved'
      AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  )
BEGIN
  SELECT RAISE(ABORT,'executing effect requires a live approval');
END;

-- Execution lifetime and current task/lease/dispatch proof.
CREATE TRIGGER trg_agent_effect_intent_executing_lifetime_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status='executing'
  AND NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
BEGIN
  SELECT RAISE(ABORT,'executing effect must remain live');
END;

CREATE TRIGGER trg_agent_effect_intent_executing_task_lease_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status='executing'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_tasks t
    JOIN agent_task_leases l ON l.lease_id=NEW.lease_id
    JOIN agent_task_dispatches d ON d.dispatch_id=NEW.dispatch_id
    WHERE t.task_id=NEW.task_id
      AND t.status='running'
      AND t.execution_started_at_epoch_seconds IS NOT NULL
      AND t.current_lease_id=NEW.lease_id
      AND l.task_id=t.task_id
      AND l.dispatch_id=d.dispatch_id
      AND l.workload_id=NEW.workload_id
      AND l.released_at_epoch_seconds IS NULL
      AND l.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND d.task_id=t.task_id
      AND d.status='claimed'
      AND d.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  )
BEGIN
  SELECT RAISE(ABORT,'executing effect requires a live task lease and claimed dispatch');
END;

CREATE TRIGGER trg_agent_effect_intent_executing_workload_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status='executing'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_tasks t
    JOIN agent_workload_identities w ON w.workload_id=NEW.workload_id
    JOIN agent_registry a ON a.agent_id=w.agent_id
    WHERE t.task_id=NEW.task_id
      AND w.agent_id=t.assigned_agent_id
      AND w.status='active'
      AND w.not_before_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
      AND w.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND a.lifecycle_state='active'
  )
BEGIN
  SELECT RAISE(ABORT,'executing effect requires an active workload and registered agent');
END;

CREATE TRIGGER trg_agent_effect_intent_executing_capability_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status='executing'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_tasks t
    JOIN agent_capability_grants g ON g.grant_id=NEW.grant_id
    JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
    WHERE t.task_id=NEW.task_id
      AND g.workload_id=NEW.workload_id
      AND g.status='active'
      AND g.capability_id=t.required_capability_id
      AND g.tenant_id=t.tenant_id
      AND g.resource_type=t.resource_type
      AND g.resource_id=t.resource_id
      AND g.operation=t.operation
      AND g.policy_version=t.policy_version
      AND g.not_before_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
      AND g.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND c.status='active'
      AND c.approval_class=NEW.approval_class
  )
BEGIN
  SELECT RAISE(ABORT,'executing effect requires the exact active capability grant');
END;

CREATE TRIGGER trg_agent_effect_intent_executing_policy_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status='executing'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_tasks t
    JOIN agent_policy_decisions p ON p.decision_id=NEW.policy_decision_id
    WHERE t.task_id=NEW.task_id
      AND p.decision='allow'
      AND p.workload_id=NEW.workload_id
      AND p.grant_id=NEW.grant_id
      AND p.tenant_id=t.tenant_id
      AND p.capability_id=t.required_capability_id
      AND p.resource_type=t.resource_type
      AND p.resource_id=t.resource_id
      AND p.operation=t.operation
      AND p.policy_version=t.policy_version
      AND p.created_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
      AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER))
  )
BEGIN
  SELECT RAISE(ABORT,'executing effect requires the exact current allow policy decision');
END;

-- Outcome fields remain immutable and must be complete at commit.
CREATE TRIGGER trg_agent_effect_intent_committed_outcome_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status='committed'
  AND (NEW.committed_external_reference IS NULL OR NEW.outcome_sha256 IS NULL)
BEGIN
  SELECT RAISE(ABORT,'committed effect requires complete external outcome evidence');
END;

CREATE TRIGGER trg_agent_effect_intent_committed_reference_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status<>'committed'
  AND OLD.status<>'committed'
  AND NEW.committed_external_reference IS NOT OLD.committed_external_reference
BEGIN
  SELECT RAISE(ABORT,'external reference is immutable outside the committed transition');
END;

CREATE TRIGGER trg_agent_effect_intent_outcome_hash_guard
BEFORE UPDATE ON agent_effect_intents
WHEN NEW.status NOT IN ('committed','outcome_unknown')
  AND NEW.outcome_sha256 IS NOT OLD.outcome_sha256
BEGIN
  SELECT RAISE(ABORT,'outcome hash is immutable before a terminal outcome');
END;
