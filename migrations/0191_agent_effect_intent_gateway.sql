-- Prepared, policy-bound effect intents. This table does not execute effects.
CREATE TABLE agent_effect_intents (
  effect_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES agent_tasks(task_id),
  dispatch_id TEXT NOT NULL REFERENCES agent_task_dispatches(dispatch_id),
  lease_id TEXT NOT NULL REFERENCES agent_task_leases(lease_id),
  workload_id TEXT NOT NULL REFERENCES agent_workload_identities(workload_id),
  grant_id TEXT NOT NULL REFERENCES agent_capability_grants(grant_id),
  policy_decision_id TEXT NOT NULL REFERENCES agent_policy_decisions(decision_id),
  effect_type TEXT NOT NULL CHECK(length(trim(effect_type))>0),
  resource_type TEXT NOT NULL CHECK(length(trim(resource_type))>0),
  resource_id TEXT NOT NULL CHECK(length(trim(resource_id))>0),
  operation TEXT NOT NULL CHECK(length(trim(operation))>0),
  policy_version TEXT NOT NULL CHECK(length(trim(policy_version))>0),
  approval_class TEXT NOT NULL CHECK(approval_class IN ('none','human','owner')),
  status TEXT NOT NULL CHECK(status IN ('prepared','approval_pending','authorized','executing','committed','rejected','outcome_unknown')),
  payload_json TEXT NOT NULL CHECK(json_valid(payload_json) AND length(payload_json)<=65536),
  payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
  effect_sha256 TEXT NOT NULL CHECK(length(effect_sha256)=64 AND effect_sha256 NOT GLOB '*[^0-9a-f]*'),
  approval_id TEXT REFERENCES agent_approval_records(approval_id),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>created_at_epoch_seconds),
  committed_external_reference TEXT,
  outcome_sha256 TEXT CHECK(outcome_sha256 IS NULL OR
    (length(outcome_sha256)=64 AND outcome_sha256 NOT GLOB '*[^0-9a-f]*')),
  CHECK(
    (approval_class='none' AND status NOT IN ('approval_pending'))
    OR (approval_class IN ('human','owner') AND status<>'prepared')
  ),
  CHECK(status<>'committed' OR
    (committed_external_reference IS NOT NULL AND length(trim(committed_external_reference))>0 AND outcome_sha256 IS NOT NULL)),
  CHECK(status<>'outcome_unknown' OR outcome_sha256 IS NOT NULL),
  CHECK((status IN ('prepared','approval_pending','rejected') AND committed_external_reference IS NULL)
    OR status IN ('authorized','executing','committed','outcome_unknown'))
);

CREATE INDEX idx_agent_effect_intents_task_status
  ON agent_effect_intents(task_id,status,created_at_epoch_seconds);
CREATE INDEX idx_agent_effect_intents_lease_status
  ON agent_effect_intents(lease_id,status,expires_at_epoch_seconds);

CREATE TRIGGER trg_agent_effect_intent_insert_guard
BEFORE INSERT ON agent_effect_intents
WHEN NEW.approval_id IS NOT NULL
  OR NOT (NEW.approval_class='none' AND NEW.status='prepared')
  OR NOT EXISTS (
    SELECT 1
    FROM agent_tasks t
    WHERE t.task_id=NEW.task_id
      AND t.status='running'
      AND t.execution_started_at_epoch_seconds IS NOT NULL
      AND t.current_lease_id=NEW.lease_id
      AND t.resource_type=NEW.resource_type
      AND t.resource_id=NEW.resource_id
      AND t.operation=NEW.operation
      AND t.policy_version=NEW.policy_version
      AND (t.deadline_epoch_seconds IS NULL OR t.deadline_epoch_seconds>=NEW.expires_at_epoch_seconds)
  )
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_dispatch_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_task_dispatches d
  WHERE d.dispatch_id=NEW.dispatch_id
    AND d.task_id=NEW.task_id
    AND d.status='claimed'
    AND d.workload_id=NEW.workload_id
    AND d.grant_id=NEW.grant_id
    AND d.policy_decision_id=NEW.policy_decision_id
    AND d.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_lease_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_task_leases l
  WHERE l.lease_id=NEW.lease_id
    AND l.task_id=NEW.task_id
    AND l.dispatch_id=NEW.dispatch_id
    AND l.workload_id=NEW.workload_id
    AND l.released_at_epoch_seconds IS NULL
    AND l.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
    AND l.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_workload_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_workload_identities w
  JOIN agent_tasks t ON t.task_id=NEW.task_id
  JOIN agent_registry a ON a.agent_id=w.agent_id
  WHERE w.workload_id=NEW.workload_id
    AND w.agent_id=t.assigned_agent_id
    AND w.status='active'
    AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND w.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
    AND a.lifecycle_state='active'
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_grant_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_capability_grants g
  JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
  JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE g.grant_id=NEW.grant_id
    AND g.workload_id=NEW.workload_id
    AND g.tenant_id=t.tenant_id
    AND g.capability_id=t.required_capability_id
    AND g.status='active'
    AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND g.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
    AND g.resource_type=NEW.resource_type
    AND g.resource_id=NEW.resource_id
    AND g.operation=NEW.operation
    AND g.policy_version=NEW.policy_version
    AND c.status='active'
    AND c.approval_class=NEW.approval_class
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

CREATE TRIGGER trg_agent_effect_intent_insert_policy_guard
BEFORE INSERT ON agent_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_policy_decisions p
  JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE p.decision_id=NEW.policy_decision_id
    AND p.decision='allow'
    AND p.workload_id=NEW.workload_id
    AND p.grant_id=NEW.grant_id
    AND p.tenant_id=t.tenant_id
    AND p.capability_id=t.required_capability_id
    AND p.resource_type=NEW.resource_type
    AND p.resource_id=NEW.resource_id
    AND p.operation=NEW.operation
    AND p.policy_version=NEW.policy_version
    AND p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
    AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'effect intent must bind to a live running task, lease, exact grant and allow decision');
END;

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
    OR (OLD.status='approval_pending' AND NEW.status='rejected')
    OR (OLD.status='authorized' AND NEW.status IN ('executing','rejected'))
    OR (OLD.status='executing' AND NEW.status IN ('committed','rejected','outcome_unknown'))
    OR (OLD.status='outcome_unknown' AND NEW.status IN ('committed','rejected'))
  )
  OR (
    NEW.approval_id IS NOT OLD.approval_id
    AND NOT (
      OLD.approval_id IS NULL
      AND NEW.approval_id IS NOT NULL
      AND OLD.status='approval_pending'
      AND NEW.status='authorized'
      AND EXISTS (
        SELECT 1 FROM agent_approval_records approval
        WHERE approval.approval_id=NEW.approval_id
          AND approval.decision='approved'
          AND approval.effect_sha256=NEW.effect_sha256
          AND approval.policy_version=NEW.policy_version
          AND approval.authority_class=NEW.approval_class
          AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
          AND NOT EXISTS (
            SELECT 1 FROM agent_approval_events revoked
            WHERE revoked.approval_id=approval.approval_id AND revoked.event_type='revoked'
          )
      )
    )
  )
  OR (
    NEW.status='authorized'
    AND NEW.approval_class<>'none'
    AND (NEW.approval_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM agent_approval_records approval
      WHERE approval.approval_id=NEW.approval_id
        AND approval.decision='approved'
        AND approval.effect_sha256=NEW.effect_sha256
        AND approval.policy_version=NEW.policy_version
        AND approval.authority_class=NEW.approval_class
        AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
        AND NOT EXISTS (SELECT 1 FROM agent_approval_events revoked
          WHERE revoked.approval_id=approval.approval_id AND revoked.event_type='revoked')
    ))
  )
  OR (
    NEW.status='authorized' AND NEW.approval_class='none' AND NEW.approval_id IS NOT NULL
  )
  OR (
    NEW.status='executing' AND NEW.approval_class<>'none'
    AND NOT EXISTS (
      SELECT 1 FROM agent_approval_records approval
      WHERE approval.approval_id=NEW.approval_id AND approval.decision='approved'
        AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
        AND NOT EXISTS (SELECT 1 FROM agent_approval_events revoked
          WHERE revoked.approval_id=approval.approval_id AND revoked.event_type='revoked')
    )
  )
  OR (
    NEW.status='executing' AND (
      NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
      OR NOT EXISTS (
        SELECT 1 FROM agent_tasks t
        JOIN agent_task_leases l ON l.lease_id=NEW.lease_id
        JOIN agent_task_dispatches d ON d.dispatch_id=NEW.dispatch_id
        JOIN agent_workload_identities w ON w.workload_id=NEW.workload_id
        JOIN agent_registry a ON a.agent_id=w.agent_id
        JOIN agent_capability_grants g ON g.grant_id=NEW.grant_id
        JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
        JOIN agent_policy_decisions p ON p.decision_id=NEW.policy_decision_id
        WHERE t.task_id=NEW.task_id AND t.status='running'
          AND t.execution_started_at_epoch_seconds IS NOT NULL AND t.current_lease_id=NEW.lease_id
          AND l.task_id=t.task_id AND l.dispatch_id=d.dispatch_id AND l.workload_id=NEW.workload_id
          AND l.released_at_epoch_seconds IS NULL AND l.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
          AND d.task_id=t.task_id AND d.status='claimed' AND d.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
          AND w.agent_id=t.assigned_agent_id AND w.status='active'
          AND w.not_before_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
          AND w.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
          AND a.lifecycle_state='active'
          AND g.workload_id=NEW.workload_id AND g.status='active'
          AND g.capability_id=t.required_capability_id AND g.tenant_id=t.tenant_id
          AND g.resource_type=t.resource_type AND g.resource_id=t.resource_id
          AND g.operation=t.operation AND g.policy_version=t.policy_version
          AND g.not_before_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
          AND g.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
          AND c.status='active' AND c.approval_class=NEW.approval_class
          AND p.decision='allow' AND p.workload_id=NEW.workload_id AND p.grant_id=NEW.grant_id
          AND p.tenant_id=t.tenant_id AND p.capability_id=t.required_capability_id
          AND p.resource_type=t.resource_type AND p.resource_id=t.resource_id
          AND p.operation=t.operation AND p.policy_version=t.policy_version
          AND p.created_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
          AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER))
      )
    )
  )
  OR (NEW.status='committed' AND
      (NEW.committed_external_reference IS NULL OR NEW.outcome_sha256 IS NULL))
  OR (NEW.status<>'committed' AND OLD.status<>'committed'
      AND NEW.committed_external_reference IS NOT OLD.committed_external_reference)
  OR (NEW.status NOT IN ('committed','outcome_unknown') AND
      NEW.outcome_sha256 IS NOT OLD.outcome_sha256)
BEGIN
  SELECT RAISE(ABORT,'effect intent is immutable except for valid approval and outcome transitions');
END;

CREATE TRIGGER trg_agent_effect_intent_no_delete
BEFORE DELETE ON agent_effect_intents
BEGIN
  SELECT RAISE(ABORT,'effect intents are retained as execution evidence');
END;
