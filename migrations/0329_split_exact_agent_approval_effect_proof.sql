-- Keep the exact-effect approval proof within Cloudflare D1's expression-depth
-- limit. The 0327 combined identity/state/time predicate is logically correct,
-- but D1 can exceed SQLite's depth-100 limit while compiling it alongside the
-- approval table's other guards. Each fragment remains correlated to the same
-- unique effect_id, so facts from separate effects cannot be combined.

DROP TRIGGER IF EXISTS trg_agent_approval_owner_effect_identity_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_human_effect_identity_guard;

CREATE TRIGGER trg_agent_approval_requires_live_owner_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND (
    NEW.effect_id IS NULL
    OR NEW.reviewer_grant_id IS NOT NULL
    OR NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
    OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
    OR NEW.requester_principal_type<>'agent'
  )
BEGIN
  SELECT RAISE(ABORT,'owner approval requires a valid exact-effect request shape');
END;

CREATE TRIGGER trg_agent_approval_owner_effect_identity_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id
      AND e.effect_sha256=NEW.effect_sha256
      AND e.policy_version=NEW.policy_version
      AND e.approval_class='owner'
  )
BEGIN
  SELECT RAISE(ABORT,'owner approval must bind to the exact effect identity');
END;

CREATE TRIGGER trg_agent_approval_owner_effect_state_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id
      AND e.status='approval_pending'
      AND e.approval_id IS NULL
      AND e.workload_id=NEW.requester_principal_id
  )
BEGIN
  SELECT RAISE(ABORT,'owner approval requires the exact pending effect and requester');
END;

CREATE TRIGGER trg_agent_approval_owner_effect_time_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id
      AND e.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
      AND e.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
  )
BEGIN
  SELECT RAISE(ABORT,'owner approval must fit within the exact effect lifetime');
END;

CREATE TRIGGER trg_agent_approval_requires_live_human_reviewer_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND (
    NEW.effect_id IS NULL
    OR NEW.reviewer_grant_id IS NULL
    OR NEW.authority_evidence_sha256 IS NOT NULL
    OR NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
    OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
    OR NEW.requester_principal_type<>'agent'
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires a valid exact-effect request shape');
END;

CREATE TRIGGER trg_agent_approval_human_effect_identity_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id
      AND e.effect_sha256=NEW.effect_sha256
      AND e.policy_version=NEW.policy_version
      AND e.approval_class='human'
  )
BEGIN
  SELECT RAISE(ABORT,'human approval must bind to the exact effect identity');
END;

CREATE TRIGGER trg_agent_approval_human_effect_state_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id
      AND e.status='approval_pending'
      AND e.approval_id IS NULL
      AND e.workload_id=NEW.requester_principal_id
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires the exact pending effect and requester');
END;

CREATE TRIGGER trg_agent_approval_human_effect_time_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id
      AND e.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
      AND e.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
  )
BEGIN
  SELECT RAISE(ABORT,'human approval must fit within the exact effect lifetime');
END;
