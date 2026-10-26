-- Human-readable IDs and test fixtures can share long prefixes. Deriving referral
-- codes from the first 16 ID characters therefore creates avoidable UNIQUE collisions.
-- Use a high-entropy opaque code for new users; the unique constraint remains authoritative.
DROP TRIGGER IF EXISTS trg_user_referral_code_on_user_insert;

CREATE TRIGGER trg_user_referral_code_on_user_insert
AFTER INSERT ON users
BEGIN
  INSERT INTO user_referral_codes (user_id, referral_code)
  VALUES (NEW.id, 'SW' || upper(hex(randomblob(16))));
END;
