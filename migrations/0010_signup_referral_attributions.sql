-- Signup referral attribution is metadata only: it never changes account role or creates commission.
-- Existing accounts receive unique shareable codes; new accounts generate one in the registration handler.
ALTER TABLE users ADD COLUMN referral_code TEXT;
UPDATE users
SET referral_code = 'SWN-' || upper(substr(hex(randomblob(8)), 1, 12))
WHERE referral_code IS NULL;
CREATE UNIQUE INDEX idx_users_referral_code ON users(referral_code);

CREATE TABLE signup_referral_attributions (
  referred_user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  referral_owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  referral_code_snapshot TEXT NOT NULL,
  referral_owner_role_snapshot TEXT NOT NULL CHECK (referral_owner_role_snapshot IN ('customer','merchant','supplier')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (referred_user_id <> referral_owner_user_id)
);
CREATE INDEX idx_signup_referral_owner_created
  ON signup_referral_attributions(referral_owner_user_id, created_at);
