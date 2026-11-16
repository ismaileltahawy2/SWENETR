-- Persist every atomically allocated verifier credential version.
-- Reservations let concurrent issuers commit in either order without weakening monotonic allocation.
CREATE TABLE agent_verifier_credential_version_reservations (
  verifier_id TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  credential_version INTEGER NOT NULL CHECK(credential_version>=1),
  allocated_at_epoch_seconds INTEGER NOT NULL CHECK(allocated_at_epoch_seconds>=0),
  PRIMARY KEY(verifier_id,verifier_version,credential_version),
  FOREIGN KEY(verifier_id,verifier_version)
    REFERENCES agent_verifier_registry(verifier_id,verifier_version)
);

INSERT INTO agent_verifier_credential_version_allocators
  (verifier_id,verifier_version,last_version)
SELECT verifier_id,verifier_version,MAX(credential_version)
FROM agent_verifier_credentials
GROUP BY verifier_id,verifier_version
ON CONFLICT(verifier_id,verifier_version) DO UPDATE SET
  last_version=MAX(agent_verifier_credential_version_allocators.last_version,excluded.last_version);

INSERT INTO agent_verifier_credential_version_reservations
  (verifier_id,verifier_version,credential_version,allocated_at_epoch_seconds)
SELECT verifier_id,verifier_version,credential_version,created_at_epoch_seconds
FROM agent_verifier_credentials;

CREATE TRIGGER trg_agent_verifier_allocator_reserve_insert
AFTER INSERT ON agent_verifier_credential_version_allocators
BEGIN
  INSERT INTO agent_verifier_credential_version_reservations
    (verifier_id,verifier_version,credential_version,allocated_at_epoch_seconds)
  VALUES (NEW.verifier_id,NEW.verifier_version,NEW.last_version,CAST(strftime('%s','now') AS INTEGER));
END;

CREATE TRIGGER trg_agent_verifier_allocator_reserve_update
AFTER UPDATE OF last_version ON agent_verifier_credential_version_allocators
WHEN NEW.last_version>OLD.last_version
BEGIN
  INSERT INTO agent_verifier_credential_version_reservations
    (verifier_id,verifier_version,credential_version,allocated_at_epoch_seconds)
  VALUES (NEW.verifier_id,NEW.verifier_version,NEW.last_version,CAST(strftime('%s','now') AS INTEGER));
END;

DROP TRIGGER IF EXISTS trg_agent_verifier_credential_insert_guard;
CREATE TRIGGER trg_agent_verifier_credential_insert_guard
BEFORE INSERT ON agent_verifier_credentials
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.not_before_epoch_seconds>NEW.created_at_epoch_seconds
  OR NEW.expires_at_epoch_seconds-NEW.not_before_epoch_seconds>7776000
  OR NOT EXISTS (
    SELECT 1 FROM agent_verifier_credential_version_reservations reservation
    WHERE reservation.verifier_id=NEW.verifier_id
      AND reservation.verifier_version=NEW.verifier_version
      AND reservation.credential_version=NEW.credential_version
  )
  OR NOT EXISTS (
    SELECT 1 FROM agent_verifier_registry verifier
    WHERE verifier.verifier_id=NEW.verifier_id
      AND verifier.verifier_version=NEW.verifier_version
      AND verifier.status='active'
      AND verifier.verification_mode='authoritative_read_only'
  )
BEGIN
  SELECT RAISE(ABORT,'verifier credential requires a reserved monotonic version and active read-only verifier');
END;
