-- Versioned verifier credentials are references only; secret bytes remain in the platform secret store.
-- This migration adds authentication metadata but does not provision credentials or enable a verifier.
CREATE TABLE agent_verifier_credentials (
  verifier_id TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  issuer TEXT NOT NULL CHECK(length(trim(issuer))>0),
  audience TEXT NOT NULL CHECK(length(trim(audience))>0),
  credential_reference TEXT NOT NULL CHECK(length(trim(credential_reference))>0),
  credential_version INTEGER NOT NULL CHECK(credential_version>=1),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','revoked')),
  not_before_epoch_seconds INTEGER NOT NULL CHECK(not_before_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>not_before_epoch_seconds),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  revoked_at_epoch_seconds INTEGER,
  PRIMARY KEY(verifier_id,verifier_version),
  UNIQUE(credential_reference,credential_version),
  FOREIGN KEY(verifier_id,verifier_version)
    REFERENCES agent_verifier_registry(verifier_id,verifier_version),
  CHECK((status='revoked' AND revoked_at_epoch_seconds IS NOT NULL)
    OR (status IN ('active','suspended') AND revoked_at_epoch_seconds IS NULL))
);

CREATE INDEX idx_agent_verifier_credentials_status
  ON agent_verifier_credentials(verifier_id,status,expires_at_epoch_seconds);

CREATE TRIGGER trg_agent_verifier_credential_insert_guard
BEFORE INSERT ON agent_verifier_credentials
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.not_before_epoch_seconds>NEW.created_at_epoch_seconds
  OR NEW.expires_at_epoch_seconds-NEW.not_before_epoch_seconds>7776000
  OR NOT EXISTS (
    SELECT 1 FROM agent_verifier_registry verifier
    WHERE verifier.verifier_id=NEW.verifier_id
      AND verifier.verifier_version=NEW.verifier_version
      AND verifier.status='active'
      AND verifier.verification_mode='authoritative_read_only'
  )
BEGIN
  SELECT RAISE(ABORT,'verifier credential requires an active read-only verifier and bounded lifetime');
END;

CREATE TRIGGER trg_agent_verifier_credential_update_guard
BEFORE UPDATE ON agent_verifier_credentials
WHEN NEW.verifier_id IS NOT OLD.verifier_id
  OR NEW.verifier_version IS NOT OLD.verifier_version
  OR NEW.issuer IS NOT OLD.issuer
  OR NEW.audience IS NOT OLD.audience
  OR NEW.credential_reference IS NOT OLD.credential_reference
  OR NEW.credential_version IS NOT OLD.credential_version
  OR NEW.not_before_epoch_seconds IS NOT OLD.not_before_epoch_seconds
  OR NEW.expires_at_epoch_seconds IS NOT OLD.expires_at_epoch_seconds
  OR NEW.created_at_epoch_seconds IS NOT OLD.created_at_epoch_seconds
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
