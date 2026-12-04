-- Transitional fail-closed bridge for exact-effect approval binding.
-- The full correlated proof in this migration exceeded D1 SQLite's expression
-- depth limit before migration 0328 could install the bounded effect_id guards.
-- Keep approvals unavailable during this short migration interval rather than
-- temporarily relying on 0326's digest-only split guards, which can combine
-- facts from different effect rows sharing a digest and policy version.
--
-- Migration 0328 adds immutable effect_id, installs bounded owner and human
-- proof fragments correlated to that exact row, and removes this hold last.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_human_reviewer_authority;

CREATE TRIGGER trg_agent_approval_migration_0327_hold
BEFORE INSERT ON agent_approval_records
BEGIN
  SELECT RAISE(ABORT,'agent approvals are temporarily held until exact effect binding is installed');
END;
