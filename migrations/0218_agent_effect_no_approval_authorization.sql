-- HR3k: explicit, auditable authorization for capabilities whose approval_class is none.
-- This migration changes only the internal authorization boundary; it does not execute adapters.

CREATE TABLE agent_effect_no_approval_authorizations (
  authorization_id TEXT PRIMARY KEY,
  effect_id TEXT NOT NULL UNIQUE REFERENCES agent_effect_intents(effect_id),
  workload_id TEXT NOT NULL REFERENCES agent_workload_identities(workload_id),
  agent_id TEXT NOT NULL REFERENCES agent_registry(agent_id),
  lease_id TEXT NOT NULL REFERENCES agent_task_leases(lease_id),
  lease_generation INTEGER NOT NULL CHECK(lease_generation>=1),
  effect_sha256 TEXT NOT NULL CHECK(length(effect_sha256)=64 AND effect_sha256 NOT GLOB '*[^0-9a-f]*'),
  payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0)
);

-- D1 expression-depth repair: split the no-approval authorization proof by domain.
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_insert_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_task_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_lease_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_capability_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_policy_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_reject_existing_approval_guard;

-- Exact prepared no-approval effect, immutable identity and live lifetime.
CREATE TRIGGER trg_agent_effect_no_approval_authorization_insert_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id
      AND e.status='prepared'
      AND e.approval_class='none'
      AND e.approval_id IS NULL
      AND e.workload_id=NEW.workload_id
      AND e.lease_id=NEW.lease_id
      AND e.effect_sha256=NEW.effect_sha256
      AND e.payload_sha256=NEW.payload_sha256
      AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
      AND e.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact live prepared effect and authority');
END;

-- The task remains running under the effect's exact resource and policy.
CREATE TRIGGER trg_agent_effect_no_approval_authorization_task_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE e.effect_id=NEW.effect_id
    AND t.status='running'
    AND t.execution_started_at_epoch_seconds IS NOT NULL
    AND t.current_lease_id=e.lease_id
    AND t.resource_type=e.resource_type
    AND t.resource_id=e.resource_id
    AND t.operation=e.operation
    AND t.policy_version=e.policy_version
    AND (t.deadline_epoch_seconds IS NULL OR t.deadline_epoch_seconds>=e.expires_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact live prepared effect and authority');
END;

-- The claimed dispatch is exact and remains valid for the effect lifetime.
CREATE TRIGGER trg_agent_effect_no_approval_authorization_dispatch_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
  WHERE e.effect_id=NEW.effect_id
    AND d.task_id=t.task_id
    AND d.status='claimed'
    AND d.workload_id=e.workload_id
    AND d.grant_id=e.grant_id
    AND d.policy_decision_id=e.policy_decision_id
    AND d.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND d.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact live prepared effect and authority');
END;

-- The exact execution lease is live and bound to the claimed dispatch.
CREATE TRIGGER trg_agent_effect_no_approval_authorization_lease_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
  JOIN agent_task_leases l ON l.lease_id=e.lease_id
  WHERE e.effect_id=NEW.effect_id
    AND l.task_id=t.task_id
    AND l.dispatch_id=d.dispatch_id
    AND l.workload_id=e.workload_id
    AND l.lease_generation=NEW.lease_generation
    AND l.released_at_epoch_seconds IS NULL
    AND l.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND l.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact live prepared effect and authority');
END;

-- Workload, assigned agent and registry identity remain active.
CREATE TRIGGER trg_agent_effect_no_approval_authorization_workload_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_workload_identities w ON w.workload_id=e.workload_id
  JOIN agent_registry a ON a.agent_id=w.agent_id
  WHERE e.effect_id=NEW.effect_id
    AND w.agent_id=NEW.agent_id
    AND t.assigned_agent_id=w.agent_id
    AND w.status='active'
    AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND w.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND w.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
    AND a.lifecycle_state='active'
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact live prepared effect and authority');
END;

-- The exact active grant and no-approval capability definition remain scoped.
CREATE TRIGGER trg_agent_effect_no_approval_authorization_capability_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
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
    AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND g.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND g.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
    AND g.resource_type=e.resource_type
    AND g.resource_id=e.resource_id
    AND g.operation=e.operation
    AND g.policy_version=e.policy_version
    AND c.status='active'
    AND c.approval_class='none'
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact live prepared effect and authority');
END;

-- The exact policy decision is allow, current and bound to the same scope.
CREATE TRIGGER trg_agent_effect_no_approval_authorization_policy_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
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
    AND p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
    AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>=e.expires_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact live prepared effect and authority');
END;

-- An effect authorized without approval must not have a parallel approval record.
CREATE TRIGGER trg_agent_effect_no_approval_authorization_reject_existing_approval_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_approval_records approval ON approval.effect_sha256=e.effect_sha256
  WHERE e.effect_id=NEW.effect_id
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization cannot coexist with an approval record');
END;

CREATE TRIGGER trg_agent_effect_no_approval_authorization_no_update
BEFORE UPDATE ON agent_effect_no_approval_authorizations
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization evidence is immutable');
END;

CREATE TRIGGER trg_agent_effect_no_approval_authorization_no_delete
BEFORE DELETE ON agent_effect_no_approval_authorizations
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization evidence is retained');
END;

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

CREATE TRIGGER trg_agent_effect_no_approval_authorization_required
BEFORE UPDATE OF status ON agent_effect_intents
WHEN OLD.status='prepared' AND NEW.status='authorized' AND OLD.approval_class='none'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_no_approval_authorizations authorization
    WHERE authorization.effect_id=OLD.effect_id
      AND authorization.workload_id=OLD.workload_id
      AND authorization.lease_id=OLD.lease_id
      AND authorization.effect_sha256=OLD.effect_sha256
      AND authorization.payload_sha256=OLD.payload_sha256
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval effect requires immutable authorization evidence');
END;

-- Rebind approval and no-approval authority without a monolithic D1 expression.
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_approval_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_approval_revocation_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_owner_reviewer_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_human_reviewer_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_human_reviewer_revocation_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_no_approval_authorization_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_supported_approval_class_guard;

-- Approved owner/human effects require the exact live approval record.
CREATE TRIGGER trg_agent_effect_attempt_approval_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
  SELECT 1 FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id
    AND e.approval_class IN ('human','owner')
)
AND NOT EXISTS (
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

-- Approval-free effects require their immutable persisted authorization proof.
CREATE TRIGGER trg_agent_effect_attempt_no_approval_authorization_guard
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
  WHERE e.effect_id=NEW.effect_id
    AND e.approval_class='none'
    AND e.approval_id IS NULL
    AND authorization.workload_id=e.workload_id
    AND authorization.lease_id=e.lease_id
    AND authorization.lease_generation=NEW.lease_generation
    AND authorization.effect_sha256=e.effect_sha256
    AND authorization.payload_sha256=e.payload_sha256
)
BEGIN
  SELECT RAISE(ABORT,'no-approval execution attempt must bind to immutable authorization evidence');
END;

CREATE TRIGGER trg_agent_effect_attempt_supported_approval_class_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (
  SELECT 1 FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id
    AND e.approval_class NOT IN ('none','human','owner')
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires a supported approval class');
END;