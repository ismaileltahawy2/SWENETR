-- Phase 2H: preserve the one-to-one Association TAHAWY source identity.
-- The source pointer is immutable once attached; corrections require compensating rows.

CREATE TRIGGER trg_association_reward_tahawy_v2_source_immutable
BEFORE UPDATE OF source_reward_id ON association_reward_tahawy_v2
WHEN NEW.source_reward_id IS NOT OLD.source_reward_id
BEGIN
  SELECT RAISE(ABORT, 'v2 Association TAHAWY source reward identity is immutable');
END;
