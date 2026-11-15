-- Durable inbox notifications for reviewers with an exact live grant.
-- Notification rows carry no proposal payload; proposal access still uses the
-- separate lease-fenced detail endpoint.
CREATE TABLE agent_review_notifications (
  notification_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  effect_id TEXT NOT NULL REFERENCES agent_effect_intents(effect_id),
  reviewer_grant_id TEXT NOT NULL REFERENCES agent_reviewer_grants(grant_id),
  kind TEXT NOT NULL CHECK(kind='approval_requested'),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
  message TEXT NOT NULL CHECK(length(trim(message)) BETWEEN 1 AND 1000),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  read_at_epoch_seconds INTEGER,
  UNIQUE(effect_id,user_id,kind)
);

CREATE INDEX idx_agent_review_notifications_inbox
  ON agent_review_notifications(user_id,read_at_epoch_seconds,created_at_epoch_seconds DESC);

CREATE TRIGGER trg_agent_review_notification_insert_guard
BEFORE INSERT ON agent_review_notifications
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  JOIN agent_missions m ON m.mission_id=t.mission_id
  JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=NEW.reviewer_grant_id
  WHERE e.effect_id=NEW.effect_id
    AND e.status='approval_pending'
    AND e.approval_class='human'
    AND reviewer.reviewer_user_id=NEW.user_id
    AND reviewer.status='active'
    AND reviewer.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
    AND reviewer.tenant_id=t.tenant_id
    AND reviewer.capability_id=t.required_capability_id
    AND reviewer.resource_type=e.resource_type
    AND reviewer.resource_id=e.resource_id
    AND reviewer.operation=e.operation
    AND reviewer.policy_version=e.policy_version
    AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=NEW.user_id)
)
BEGIN
  SELECT RAISE(ABORT,'review notification requires an exact active reviewer grant');
END;

CREATE TRIGGER trg_agent_review_notification_update_guard
BEFORE UPDATE ON agent_review_notifications
WHEN NOT (
  OLD.read_at_epoch_seconds IS NULL
  AND NEW.read_at_epoch_seconds IS NOT NULL
  AND NEW.notification_id=OLD.notification_id
  AND NEW.user_id=OLD.user_id
  AND NEW.effect_id=OLD.effect_id
  AND NEW.reviewer_grant_id=OLD.reviewer_grant_id
  AND NEW.kind=OLD.kind
  AND NEW.title=OLD.title
  AND NEW.message=OLD.message
  AND NEW.created_at_epoch_seconds=OLD.created_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'review notification is immutable except one-way read acknowledgement');
END;

CREATE TRIGGER trg_agent_review_notification_no_delete
BEFORE DELETE ON agent_review_notifications
BEGIN
  SELECT RAISE(ABORT,'review notifications are retained as audit evidence');
END;
