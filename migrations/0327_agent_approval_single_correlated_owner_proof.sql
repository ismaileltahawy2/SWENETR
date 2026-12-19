-- Transitional fail-closed bridge for exact-effect approval binding.
-- Do not install digest-correlated partial authority proofs here: effect digests
-- are not unique on agent_effect_intents, so independent predicates could match
-- different effect rows. Keep approvals unavailable until 0328 has installed
-- bounded checks correlated to the immutable effect_id.

-- Install the next hold before retiring the previous hold so the boundary
-- remains closed throughout this migration.
CREATE TRIGGER trg_agent_approval_migration_0327_hold
BEFORE INSERT ON agent_approval_records
BEGIN
  SELECT RAISE(ABORT,'agent approvals are temporarily held until exact effect binding is installed');
END;

DROP TRIGGER IF EXISTS trg_agent_approval_migration_0326_hold;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_human_reviewer_authority;
