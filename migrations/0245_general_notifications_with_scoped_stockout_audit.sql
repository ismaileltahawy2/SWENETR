-- General notifications may be user-facing without belonging to a stockout route.
-- Keep stockout notifications route-linked and immutable; unrelated notifications
-- retain their editable lifecycle and cannot be reclassified as route audit evidence.

PRAGMA defer_foreign_keys = ON;

CREATE TABLE user_notifications_rebuild_0245 (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK(kind IN ('stockout_referral','general')),
  route_id TEXT REFERENCES stockout_referral_routes(id),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
  message TEXT NOT NULL CHECK(length(trim(message)) BETWEEN 1 AND 1000),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  read_at TEXT,
  CHECK(
    (kind='stockout_referral' AND route_id IS NOT NULL)
    OR (kind='general' AND route_id IS NULL)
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
