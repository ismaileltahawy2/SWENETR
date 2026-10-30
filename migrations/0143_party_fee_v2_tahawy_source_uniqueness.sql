-- Phase 2G: one-to-one source mirror guarantees for TAHAWY child ledgers.
-- The minor-unit ledgers enforce the pool caps; uniqueness prevents multiplying
-- a valid source row by inserting duplicate TAHAWY mirrors.

CREATE UNIQUE INDEX idx_association_reward_tahawy_v2_source_unique
  ON association_reward_tahawy_v2(source_reward_id)
  WHERE source_reward_id IS NOT NULL;

CREATE UNIQUE INDEX idx_budget_surplus_tahawy_entries_v2_source_unique
  ON budget_surplus_tahawy_entries_v2(source_surplus_id)
  WHERE source_surplus_id IS NOT NULL;
