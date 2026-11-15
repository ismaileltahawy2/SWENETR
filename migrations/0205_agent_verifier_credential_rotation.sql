-- Allow credential rotation without changing the immutable verifier implementation version.
-- Every credential version remains independently revocable and auditable.
DROP TRIGGER IF EXISTS trg_agent_verifier_credential_insert_guard;
DROP TRIGGER IF EXISTS trg_agent_verifier_credential_update_guard;
DROP TRIGGER IF EXISTS trg_agent_verifier_credential_no_delete;
DROP INDEX IF EXISTS idx_agent_verifier_credentials_status;

ALTER TABLE agent_verifier_credentials RENAME TO agent_verifier_credentials_legacy;

CREATE TABLE agent_verifier_credentials (
  verifier_id TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  credential_version INTEGER NOT NULL CHECK(credential_version>=1),
  issuer TEXT NOT NULL CHECK(length(trim(issuer))>0),
  audience TEXT NOT NULL CHECK(length(trim(audience))>0),
  credential_reference TEXT NOT NULL CHECK(length(trim(credential_reference))>0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','revoked')),
  not_before_epoch_seconds INTEGER NOT NULL CHECK(not_before_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>not_before_epoch_seconds),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  revoked_at_epoch_seconds INTEGER,
  issued_by_user_id TEXT NOT NULL CHECK(length(trim(issued_by_user_id))>0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>=12),
  PRIMARY KEY(verifier_id,verifier_version,credential_version),
  UNIQUE(credential_reference),
  FOREIGN KEY(verifier_id,verifier_version)
    REFERENCES agent_verifier_registry(verifier_id,verifier_version),
  CHECK((status='revoked' AND revoked_at_epoch_seconds IS NOT NULL)
    OR (status IN ('active','suspended') AND revoked_at_epoch_seconds IS NULL))
);

INSERT INTO agent_verifier_credentials (
  verifier_id,verifier_version,credential_version,issuer,audience,credential_reference,
  status,not_before_epoch_seconds,expires_at_epoch_seconds,created_at_epoch_seconds,
  revoked_at_epoch_seconds,issued_by_user_id,idempotency_key
)
SELECT verifier_id,verifier_version,credential_version,issuer,audience,credential_reference,
  status,not_before_epoch_seconds,expires_at_epoch_seconds,created_at_epoch_seconds,
  revoked_at_epoch_seconds,'system:migration-0205',
  'migration-0205:'||verifier_id||':'||verifier_version
FROM agent_verifier_credentials_legacy;

DROP TABLE agent_verifier_credentials_legacy;

CREATE INDEX idx_agent_verifier_credentials_status
  ON agent_verifier_credentials(verifier_id,verifier_version,status,expires_at_epoch_seconds);

CREATE TRIGGER trg_agent_verifier_credential_insert_guard
BEFORE INSERT ON agent_verifier_credentials
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.not_before_epoch_seconds>NEW.created_at_epoch_seconds
  OR NEW.expires_at_epoch_seconds-NEW.not_before_epoch_seconds>7776000
  OR NEW.credential_version<>(COALESCE((
    SELECT MAX(existing.credential_version)
    FROM agent_verifier_credentials existing
    WHERE existing.verifier_id=NEW.verifier_id
      AND existing.verifier_version=NEW.verifier_version
  ),0)+1)
  OR NOT EXISTS (
    SELECT 1 FROM agent_verifier_registry verifier
    WHERE verifier.verifier_id=NEW.verifier_id
      AND verifier.verifier_version=NEW.verifier_version
      AND verifier.status='active'
      AND verifier.verification_mode='authoritative_read_only'
  )
BEGIN
  SELECT RAISE(ABORT,'verifier credential requires an active read-only verifier and next bounded credential version');
END;

CREATE TRIGGER trg_agent_verifier_credential_update_guard
BEFORE UPDATE ON agent_verifier_credentials
WHEN NEW.verifier_id IS NOT OLD.verifier_id
  OR NEW.verifier_version IS NOT OLD.verifier_version
  OR NEW.credential_version IS NOT OLD.credential_version
  OR NEW.issuer IS NOT OLD.issuer
  OR NEW.audience IS NOT OLD.audience
  OR NEW.credential_reference IS NOT OLD.credential_reference
  OR NEW.not_before_epoch_seconds IS NOT OLD.not_before_epoch_seconds
  OR NEW.expires_at_epoch_seconds IS NOT OLD.expires_at_epoch_seconds
  OR NEW.created_at_epoch_seconds IS NOT OLD.created_at_epoch_seconds
  OR NEW.issued_by_user_id IS NOT OLD.issued_by_user_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NOT (
    (OLD.status='active' AND NEW.status IN ('suspended','revoked'))
    OR (OLD.status='suspended' AND NEW.status IN ('active','revoked'))
  )
  OR (NEW.status='revoked' AND NEW.revoked_at_epoch_seconds IS NULL)
  OR (NEW.status<>'revoked' AND NEW.revoked_at_epoch_seconds IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT,'verifier credential identity is immutable; only lifecycle changes are allowed');
END;

CREATE TRIGGER trg_agent_verifier_credential_no_delete
BEFORE DELETE ON agent_verifier_credentials
BEGIN
  SELECT RAISE(ABORT,'verifier credentials are retained as security evidence');
END;
