-- Tenant-scoped human reviewers are explicit grants, not global user roles.
-- Every grant is bound to one tenant, capability, resource, operation and policy.
CREATE TABLE agent_reviewer_grants (
  grant_id TEXT PRIMARY KEY,
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0 AND tenant_id<>'*'),
  capability_id TEXT NOT NULL REFERENCES agent_capability_definitions(capability_id),
  resource_type TEXT NOT NULL CHECK(length(trim(resource_type))>0),
  resource_id TEXT NOT NULL CHECK(length(trim(resource_id))>0 AND resource_id<>'*'),
  operation TEXT NOT NULL CHECK(length(trim(operation))>0),
  policy_version TEXT NOT NULL CHECK(length(trim(policy_version))>0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
  not_before_epoch_seconds INTEGER NOT NULL CHECK(not_before_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>not_before_epoch_seconds),
  issued_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  revoked_at_epoch_seconds INTEGER,
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  CHECK((status='active' AND revoked_at_epoch_seconds IS NULL)
     OR (status='revoked' AND revoked_at_epoch_seconds>=created_at_epoch_seconds))
);

CREATE INDEX idx_agent_reviewer_grants_scope
  ON agent_reviewer_grants(reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,status,expires_at_epoch_seconds);

CREATE TABLE agent_reviewer_grant_events (
  event_id TEXT PRIMARY KEY,
  grant_id TEXT NOT NULL REFERENCES agent_reviewer_grants(grant_id),
  event_type TEXT NOT NULL CHECK(event_type='revoked'),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  UNIQUE(grant_id,event_type)
);

ALTER TABLE agent_approval_records
  ADD COLUMN reviewer_grant_id TEXT REFERENCES agent_reviewer_grants(grant_id);

CREATE INDEX idx_agent_approval_reviewer_grant
  ON agent_approval_records(reviewer_grant_id);



-- Immutable evidence for each effect invalidated by a reviewer-grant revocation.
CREATE TABLE agent_effect_events (
  event_id TEXT PRIMARY KEY,
  effect_id TEXT NOT NULL REFERENCES agent_effect_intents(effect_id),
  event_type TEXT NOT NULL CHECK(event_type='reviewer_grant_revoked'),
  from_status TEXT NOT NULL CHECK(from_status='authorized'),
  to_status TEXT NOT NULL CHECK(to_status='rejected'),
  reviewer_grant_id TEXT NOT NULL REFERENCES agent_reviewer_grants(grant_id),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  UNIQUE(effect_id,event_type)
);

CREATE TRIGGER trg_agent_effect_event_no_update
BEFORE UPDATE ON agent_effect_events
BEGIN
  SELECT RAISE(ABORT,'effect events are immutable');
END;

CREATE TRIGGER trg_agent_effect_event_no_delete
BEFORE DELETE ON agent_effect_events
BEGIN
  SELECT RAISE(ABORT,'effect events are retained as audit evidence');
END;

-- Grant issuance can only describe an active human-review capability with an exact scope.
CREATE TRIGGER trg_agent_reviewer_grant_insert_guard
BEFORE INSERT ON agent_reviewer_grants
WHEN NOT EXISTS (
  SELECT 1 FROM agent_capability_definitions c
  WHERE c.capability_id=NEW.capability_id
    AND c.status='active'
    AND c.approval_class='human'
    AND c.resource_type=NEW.resource_type
    AND c.operation=NEW.operation
    AND c.policy_version=NEW.policy_version
    AND NEW.not_before_epoch_seconds>=NEW.created_at_epoch_seconds
    AND NEW.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
    AND NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds+7776000
)
BEGIN
  SELECT RAISE(ABORT,'reviewer grant must match an active human capability and exact scope');
END;

CREATE TRIGGER trg_agent_reviewer_grant_event_insert_guard
BEFORE INSERT ON agent_reviewer_grant_events
WHEN NEW.event_type<>'revoked'
  OR NOT EXISTS (
    SELECT 1 FROM agent_reviewer_grants g
    WHERE g.grant_id=NEW.grant_id
      AND g.status='active'
      AND NEW.created_at_epoch_seconds>=g.created_at_epoch_seconds
  )
BEGIN
  SELECT RAISE(ABORT,'reviewer grant revocation must reference an active grant');
END;

CREATE TRIGGER trg_agent_reviewer_grant_event_revoke
AFTER INSERT ON agent_reviewer_grant_events
WHEN NEW.event_type='revoked'
BEGIN
  UPDATE agent_reviewer_grants
  SET status='revoked',revoked_at_epoch_seconds=NEW.created_at_epoch_seconds
  WHERE grant_id=NEW.grant_id AND status='active';
END;

CREATE TRIGGER trg_agent_reviewer_grant_update_guard
BEFORE UPDATE ON agent_reviewer_grants
WHEN NOT (
  OLD.status='active' AND NEW.status='revoked'
  AND NEW.grant_id=OLD.grant_id
  AND NEW.reviewer_user_id=OLD.reviewer_user_id
  AND NEW.tenant_id=OLD.tenant_id
  AND NEW.capability_id=OLD.capability_id
  AND NEW.resource_type=OLD.resource_type
  AND NEW.resource_id=OLD.resource_id
  AND NEW.operation=OLD.operation
  AND NEW.policy_version=OLD.policy_version
  AND NEW.not_before_epoch_seconds=OLD.not_before_epoch_seconds
  AND NEW.expires_at_epoch_seconds=OLD.expires_at_epoch_seconds
  AND NEW.issued_by_user_id=OLD.issued_by_user_id
  AND NEW.created_at_epoch_seconds=OLD.created_at_epoch_seconds
  AND NEW.idempotency_key=OLD.idempotency_key
  AND EXISTS (
    SELECT 1 FROM agent_reviewer_grant_events e
    WHERE e.grant_id=OLD.grant_id AND e.event_type='revoked'
      AND e.created_at_epoch_seconds=NEW.revoked_at_epoch_seconds
  )
)
BEGIN
  SELECT RAISE(ABORT,'reviewer grants are immutable except event-backed revocation');
END;

CREATE TRIGGER trg_agent_reviewer_grant_no_delete
BEFORE DELETE ON agent_reviewer_grants
BEGIN
  SELECT RAISE(ABORT,'reviewer grants are retained as audit evidence');
END;

CREATE TRIGGER trg_agent_reviewer_grant_event_no_update
BEFORE UPDATE ON agent_reviewer_grant_events
BEGIN
  SELECT RAISE(ABORT,'reviewer grant events are immutable');
END;

CREATE TRIGGER trg_agent_reviewer_grant_event_no_delete
BEFORE DELETE ON agent_reviewer_grant_events
BEGIN
  SELECT RAISE(ABORT,'reviewer grant events are retained as audit evidence');
END;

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

-- D1-compatible owner and tenant-human approval proofs.
-- Owner checks remain in the independently bounded live-owner guards created
-- by the preceding 0326 migration. Human checks are split by authority source
-- so no single trigger compiles the full multi-table expression tree.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority_owner;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority_human;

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

DROP TRIGGER trg_agent_approval_decision_transitions_effect;

CREATE TRIGGER trg_agent_approval_owner_decision_transitions_effect
AFTER INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
BEGIN
  UPDATE agent_effect_intents
  SET status=CASE WHEN NEW.decision='approved' THEN 'authorized' ELSE 'rejected' END,
      approval_id=CASE WHEN NEW.decision='approved' THEN NEW.approval_id ELSE NULL END
  WHERE effect_sha256=NEW.effect_sha256
    AND policy_version=NEW.policy_version
    AND approval_class='owner'
    AND status='approval_pending'
    AND approval_id IS NULL;
END;

CREATE TRIGGER trg_agent_approval_human_decision_transitions_effect
AFTER INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
BEGIN
  UPDATE agent_effect_intents
  SET status=CASE WHEN NEW.decision='approved' THEN 'authorized' ELSE 'rejected' END,
      approval_id=CASE WHEN NEW.decision='approved' THEN NEW.approval_id ELSE NULL END
  WHERE effect_sha256=NEW.effect_sha256
    AND policy_version=NEW.policy_version
    AND approval_class='human'
    AND status='approval_pending'
    AND approval_id IS NULL;
END;


-- A reviewer grant revoked after approval must not authorize a later effect start.
CREATE TRIGGER trg_agent_human_effect_requires_live_reviewer_grant
BEFORE UPDATE OF status ON agent_effect_intents
WHEN NEW.status='executing'
  AND NEW.approval_class='human'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_approval_records approval
    JOIN agent_reviewer_grants reviewer
      ON reviewer.grant_id=approval.reviewer_grant_id
    WHERE approval.approval_id=NEW.approval_id
      AND approval.authority_class='human'
      AND approval.decision='approved'
      AND approval.effect_sha256=NEW.effect_sha256
      AND approval.policy_version=NEW.policy_version
      AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND reviewer.status='active'
      AND reviewer.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND NOT EXISTS (
        SELECT 1 FROM agent_approval_events revoked
        WHERE revoked.approval_id=approval.approval_id
          AND revoked.event_type='revoked'
      )
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires a live reviewer grant at execution start');
END;


-- Revoking a reviewer grant invalidates any approved-but-not-started effects
-- that depended on that grant. In-flight effects are not silently rewritten.
CREATE TRIGGER trg_agent_reviewer_grant_revocation_rejects_pending_effects
AFTER INSERT ON agent_reviewer_grant_events
WHEN NEW.event_type='revoked'
BEGIN
  INSERT INTO agent_effect_events
    (event_id,effect_id,event_type,from_status,to_status,reviewer_grant_id,
     actor_user_id,reason_code,idempotency_key,created_at_epoch_seconds)
  SELECT NEW.event_id || ':' || effect.effect_id,effect.effect_id,'reviewer_grant_revoked',
    'authorized','rejected',NEW.grant_id,NEW.actor_user_id,NEW.reason_code,
    NEW.idempotency_key || ':' || effect.effect_id,NEW.created_at_epoch_seconds
  FROM agent_effect_intents effect
  JOIN agent_approval_records approval ON approval.approval_id=effect.approval_id
  WHERE effect.status='authorized'
    AND effect.approval_class='human'
    AND approval.reviewer_grant_id=NEW.grant_id
    AND approval.authority_class='human'
    AND approval.decision='approved';

  UPDATE agent_effect_intents
  SET status='rejected'
  WHERE status='authorized'
    AND approval_class='human'
    AND approval_id IN (
      SELECT approval_id FROM agent_approval_records
      WHERE reviewer_grant_id=NEW.grant_id
        AND authority_class='human'
        AND decision='approved'
    );
END;
