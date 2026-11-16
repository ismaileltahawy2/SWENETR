-- HR3k schema hardening: reject empty authorization identifiers at the database boundary.
CREATE TRIGGER trg_agent_effect_no_approval_authorization_shape_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN length(trim(NEW.authorization_id))=0
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization identifier must be non-empty');
END;