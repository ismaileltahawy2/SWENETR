-- Verifier credential version reservations are durable allocation evidence.
-- Never rewrite or delete a reservation: a reserved version must remain auditable.
CREATE TRIGGER trg_agent_verifier_credential_version_reservations_no_update
BEFORE UPDATE ON agent_verifier_credential_version_reservations
BEGIN
  SELECT RAISE(ABORT,'verifier credential version reservations are immutable');
END;

CREATE TRIGGER trg_agent_verifier_credential_version_reservations_no_delete
BEFORE DELETE ON agent_verifier_credential_version_reservations
BEGIN
  SELECT RAISE(ABORT,'verifier credential version reservations are immutable');
END;
