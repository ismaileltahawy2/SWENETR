-- Existing account identities and credentials may be changed only through
-- authorized UPDATE workflows. REPLACE must not delete and recreate an account.
CREATE TRIGGER trg_users_reject_replacement
BEFORE INSERT ON users
WHEN EXISTS (
  SELECT 1 FROM users existing
  WHERE existing.id=NEW.id
     OR lower(existing.email)=lower(NEW.email)
)
BEGIN
  SELECT RAISE(ABORT,'user account identity cannot be replaced');
END;
