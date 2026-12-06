-- General notifications may be user-facing without belonging to a stockout route.
-- Keep stockout notifications route-linked and immutable; unrelated notifications
-- retain their editable lifecycle and cannot be reclassified as route audit evidence.

PRAGMA defer_foreign_keys = ON;

-- SQLite reparses every stored trigger when user_notifications is rebuilt below.
-- Retire the oversized authorization predicate first, then install bounded guards
-- that collectively preserve its exact effect, execution, scope, and authority proof.
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_insert_guard;

CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_created_at_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization timestamp cannot be in the future');
END;

CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_effect_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id AND e.status='prepared'
    AND e.approval_class='none' AND e.approval_id IS NULL
    AND e.workload_id=NEW.workload_id AND e.lease_id=NEW.lease_id
    AND e.effect_sha256=NEW.effect_sha256 AND e.payload_sha256=NEW.payload_sha256
    AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
    AND e.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization must bind the exact live prepared effect');
END;

CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_task_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE e.effect_id=NEW.effect_id
    AND t.status='running' AND t.execution_started_at_epoch_seconds IS NOT NULL
    AND t.current_lease_id=e.lease_id
    AND t.tenant_id=(SELECT tenant_id FROM agent_capability_grants WHERE grant_id=e.grant_id)
    AND t.required_capability_id=(SELECT capability_id FROM agent_capability_grants WHERE grant_id=e.grant_id)
    AND t.resource_type=e.resource_type AND t.resource_id=e.resource_id
    AND t.operation=e.operation AND t.policy_version=e.policy_version
    AND (t.deadline_epoch_seconds IS NULL OR t.deadline_epoch_seconds>=e.expires_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact running task and resource scope');
END;

CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_dispatch_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_effect_intents e
  JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
  WHERE e.effect_id=NEW.effect_id
    AND d.task_id=e.task_id AND d.status='claimed' AND d.workload_id=e.workload_id
    AND d.grant_id=e.grant_id AND d.policy_decision_id=e.policy_decision_id
    AND d.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND d.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact live claimed dispatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_lease_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_effect_intents e
  JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
  JOIN agent_task_leases l ON l.lease_id=e.lease_id
  WHERE e.effect_id=NEW.effect_id
    AND l.task_id=e.task_id AND l.dispatch_id=d.dispatch_id
    AND l.workload_id=e.workload_id AND l.lease_generation=NEW.lease_generation
    AND l.released_at_epoch_seconds IS NULL
    AND l.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND l.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact live lease generation');
END;

CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_workload_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_workload_identities w ON w.workload_id=e.workload_id
  JOIN agent_registry a ON a.agent_id=w.agent_id
  WHERE e.effect_id=NEW.effect_id
    AND e.workload_id=NEW.workload_id AND w.agent_id=NEW.agent_id
    AND t.assigned_agent_id=w.agent_id
    AND w.status='active' AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND w.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND w.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
    AND a.lifecycle_state='active'
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact active workload and agent');
END;

CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_grant_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_capability_grants g ON g.grant_id=e.grant_id
  JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
  WHERE e.effect_id=NEW.effect_id
    AND g.workload_id=e.workload_id AND g.status='active'
    AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND g.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    AND g.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
    AND g.tenant_id=t.tenant_id AND g.capability_id=t.required_capability_id
    AND g.resource_type=e.resource_type AND g.resource_id=e.resource_id
    AND g.operation=e.operation AND g.policy_version=e.policy_version
    AND c.status='active' AND c.approval_class='none'
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact active capability grant');
END;

CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_policy_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
  WHERE e.effect_id=NEW.effect_id
    AND p.decision='allow' AND p.workload_id=e.workload_id
    AND p.grant_id=e.grant_id AND p.tenant_id=t.tenant_id
    AND p.capability_id=t.required_capability_id
    AND p.resource_type=e.resource_type AND p.resource_id=e.resource_id
    AND p.operation=e.operation AND p.policy_version=e.policy_version
    AND p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
    AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>=e.expires_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact allowing policy decision');
END;

-- At this point legacy approval rows have only the immutable effect digest.
-- 0328 adds effect_id and 0334 upgrades this bounded exclusion to check both.
CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_approval_exclusion_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN EXISTS (
  SELECT 1 FROM agent_effect_intents e
  JOIN agent_approval_records approval ON approval.effect_sha256=e.effect_sha256
  WHERE e.effect_id=NEW.effect_id
)
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization cannot overlap an existing approval record');
END;

-- Detach the route-state guard while its referenced table is rebuilt.
DROP TRIGGER IF EXISTS trg_stockout_route_status_requires_both_notifications;

CREATE TABLE user_notifications_rebuild_0245 (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK(length(trim(kind)) BETWEEN 1 AND 80),
  route_id TEXT REFERENCES stockout_referral_routes(id),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
  message TEXT NOT NULL CHECK(length(trim(message)) BETWEEN 1 AND 1000),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  read_at TEXT,
  CHECK(
    (kind='stockout_referral' AND route_id IS NOT NULL)
    OR (kind<>'stockout_referral' AND route_id IS NULL)
  ),
  UNIQUE(route_id,user_id,kind)
);

INSERT INTO user_notifications_rebuild_0245 (
  id,user_id,kind,route_id,title,message,created_at,read_at
)
SELECT id,user_id,kind,route_id,title,message,created_at,read_at
FROM user_notifications;

DROP TABLE user_notifications;
ALTER TABLE user_notifications_rebuild_0245 RENAME TO user_notifications;

CREATE INDEX idx_user_notifications_inbox
  ON user_notifications(user_id,read_at,created_at DESC);

CREATE TRIGGER trg_stockout_route_status_requires_both_notifications
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='restock_notified'
  AND OLD.route_status='created'
  AND (
    (SELECT COUNT(*) FROM user_notifications n
     WHERE n.route_id=NEW.id
       AND n.kind='stockout_referral'
       AND n.user_id IN (NEW.original_merchant_id,NEW.receiving_merchant_id))<>2
    OR NEW.original_merchant_id=NEW.receiving_merchant_id
  )
BEGIN
  SELECT RAISE(ABORT,'stockout route cannot be marked notified until both merchants have durable notifications');
END;

CREATE TRIGGER trg_stockout_notification_identity_immutable
BEFORE UPDATE ON user_notifications
WHEN OLD.kind='stockout_referral'
  AND OLD.route_id IS NOT NULL
  AND (
    NEW.id IS NOT OLD.id
    OR NEW.user_id IS NOT OLD.user_id
    OR NEW.kind IS NOT OLD.kind
    OR NEW.route_id IS NOT OLD.route_id
    OR NEW.title IS NOT OLD.title
    OR NEW.message IS NOT OLD.message
    OR NEW.created_at IS NOT OLD.created_at
  )
BEGIN
  SELECT RAISE(ABORT,'stockout notification audit identity is immutable');
END;

CREATE TRIGGER trg_stockout_notification_no_delete
BEFORE DELETE ON user_notifications
WHEN OLD.kind='stockout_referral' AND OLD.route_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'stockout notification audit records cannot be deleted');
END;

CREATE TRIGGER trg_stockout_notification_delete_guard
BEFORE DELETE ON user_notifications
WHEN OLD.kind='stockout_referral'
BEGIN
  SELECT RAISE(ABORT,'stockout notification audit evidence cannot be deleted');
END;

CREATE TRIGGER trg_stockout_notification_audit_fields_immutable
BEFORE UPDATE ON user_notifications
WHEN (
  (OLD.kind='stockout_referral' AND OLD.route_id IS NOT NULL)
  OR (NEW.kind='stockout_referral' AND NEW.route_id IS NOT NULL)
)
BEGIN
  SELECT CASE WHEN
    NEW.id IS NOT OLD.id
    OR NEW.user_id IS NOT OLD.user_id
    OR NEW.kind IS NOT OLD.kind
    OR NEW.route_id IS NOT OLD.route_id
    OR NEW.title IS NOT OLD.title
    OR NEW.message IS NOT OLD.message
    OR NEW.created_at IS NOT OLD.created_at
  THEN RAISE(ABORT,'stockout notification audit fields are immutable')
  END;
END;

PRAGMA foreign_key_check;
PRAGMA defer_foreign_keys = OFF;
