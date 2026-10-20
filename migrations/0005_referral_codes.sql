-- Additive referral-code registry. Existing users receive a deterministic code based on their ID.
CREATE TABLE IF NOT EXISTS referral_codes (
  code TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_referral_codes_user ON referral_codes(user_id);
INSERT OR IGNORE INTO referral_codes (code,user_id)
SELECT 'SW-' || upper(substr(replace(id,'-',''),1,12)), id
FROM users;
