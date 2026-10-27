-- Durable in-app notifications for stock-out referral routing.
-- Notifications are audit-linked to the route and cannot be duplicated per recipient.
CREATE TABLE IF NOT EXISTS user_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('stockout_referral')),
  route_id TEXT NOT NULL REFERENCES stockout_referral_routes(id),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  message TEXT NOT NULL CHECK (length(trim(message)) BETWEEN 1 AND 1000),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  read_at TEXT,
  UNIQUE (route_id, user_id, kind)
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_inbox
  ON user_notifications(user_id, read_at, created_at DESC);
