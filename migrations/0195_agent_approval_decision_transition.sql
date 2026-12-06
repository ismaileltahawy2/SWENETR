-- Bind each effect digest to at most one approval decision and make the
-- decision-to-effect transition atomic.
CREATE UNIQUE INDEX idx_agent_approval_one_decision_per_effect
  ON agent_approval_records(effect_sha256);

-- D1 must be able to build a clean database by replaying migrations in order.
-- The original full owner-authority proof exceeded SQLite's expression-depth
-- limit at CREATE TRIGGER time, before forward migrations 0326-0328 could run.
-- Keep the approval boundary closed from this migration until 0328 installs
-- bounded guards correlated to the immutable effect_id. Do not replace this
-- hold with digest-wide or independently-correlated partial authority checks.
CREATE TRIGGER trg_agent_approval_requires_live_owner_authority
BEFORE INSERT ON agent_approval_records
BEGIN
  SELECT RAISE(ABORT,'agent approvals are temporarily held until exact effect binding is installed');
END;

-- Kept as a historical transition until 0328 retires it. The insert hold above
-- ensures it cannot authorize a digest-wide effect fan-out during the bridge.
CREATE TRIGGER trg_agent_approval_decision_transitions_effect
AFTER INSERT ON agent_approval_records
BEGIN
  UPDATE agent_effect_intents
  SET status=CASE WHEN NEW.decision='approved' THEN 'authorized' ELSE 'rejected' END,
      approval_id=CASE WHEN NEW.decision='approved' THEN NEW.approval_id ELSE NULL END
  WHERE effect_sha256=NEW.effect_sha256
    AND policy_version=NEW.policy_version
    AND approval_class=NEW.authority_class
    AND status='approval_pending'
    AND approval_id IS NULL;
END;
