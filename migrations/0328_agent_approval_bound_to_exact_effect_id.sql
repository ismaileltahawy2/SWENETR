-- D1-safe approval metadata guards, isolated into shallow predicates.
-- The composite owner/human shape triggers from 0327 exceeded D1's
-- expression-depth limit when compiled with the approval proof triggers.
-- Keep every original rejection condition as an independent BEFORE INSERT guard.

CREATE TRIGGER trg_agent_approval_owner_effect_id_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner' AND (NEW.effect_id IS NULL)
BEGIN
  SELECT RAISE(ABORT,'owner approval requires an exact effect identity');
END;

CREATE TRIGGER trg_agent_approval_owner_reviewer_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner' AND (NEW.reviewer_grant_id IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT,'owner approval cannot carry a reviewer grant');
END;

CREATE TRIGGER trg_agent_approval_owner_created_time_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner' AND (NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER))
BEGIN
  SELECT RAISE(ABORT,'owner approval creation time cannot be in the future');
END;

CREATE TRIGGER trg_agent_approval_owner_expiry_order_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner' AND (NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds)
BEGIN
  SELECT RAISE(ABORT,'owner approval must expire after creation');
END;

CREATE TRIGGER trg_agent_approval_owner_expiry_live_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner' AND (NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER))
BEGIN
  SELECT RAISE(ABORT,'owner approval must be live');
END;

CREATE TRIGGER trg_agent_approval_owner_requester_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner' AND (NEW.requester_principal_type<>'agent')
BEGIN
  SELECT RAISE(ABORT,'owner approval requester must be an agent');
END;

CREATE TRIGGER trg_agent_approval_human_effect_id_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND (NEW.effect_id IS NULL)
BEGIN
  SELECT RAISE(ABORT,'human approval requires an exact effect identity');
END;

CREATE TRIGGER trg_agent_approval_human_reviewer_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND (NEW.reviewer_grant_id IS NULL)
BEGIN
  SELECT RAISE(ABORT,'human approval requires a reviewer grant');
END;

CREATE TRIGGER trg_agent_approval_human_authority_evidence_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND (NEW.authority_evidence_sha256 IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT,'human approval cannot carry owner authority evidence');
END;

CREATE TRIGGER trg_agent_approval_human_created_time_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND (NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER))
BEGIN
  SELECT RAISE(ABORT,'human approval creation time cannot be in the future');
END;

CREATE TRIGGER trg_agent_approval_human_expiry_order_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND (NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds)
BEGIN
  SELECT RAISE(ABORT,'human approval must expire after creation');
END;

CREATE TRIGGER trg_agent_approval_human_expiry_live_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND (NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER))
BEGIN
  SELECT RAISE(ABORT,'human approval must be live');
END;

CREATE TRIGGER trg_agent_approval_human_requester_shape_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human' AND (NEW.requester_principal_type<>'agent')
BEGIN
  SELECT RAISE(ABORT,'human approval requester must be an agent');
END;

