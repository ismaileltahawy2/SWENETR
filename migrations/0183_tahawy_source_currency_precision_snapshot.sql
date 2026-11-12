-- Capture the currency minor-unit exponent on the source entitlement itself.
-- Existing rows remain NULL because their creation-time runtime metadata was not
-- persisted; they cannot be claimed until a reviewed historical evidence bridge exists.
ALTER TABLE association_reward_tahawy
  ADD COLUMN source_minor_digits INTEGER
  CHECK (source_minor_digits IS NULL OR source_minor_digits BETWEEN 0 AND 4);

ALTER TABLE referral_tree_rewards
  ADD COLUMN source_minor_digits INTEGER
  CHECK (source_minor_digits IS NULL OR source_minor_digits BETWEEN 0 AND 4);

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_precision_required
BEFORE INSERT ON association_reward_tahawy
WHEN NEW.source_minor_digits IS NULL
BEGIN
  SELECT RAISE(ABORT, 'Association TAHAWY reward requires source-time currency precision');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_precision_required
BEFORE INSERT ON referral_tree_rewards
WHEN NEW.source_minor_digits IS NULL
BEGIN
  SELECT RAISE(ABORT, 'Referral Tree reward requires source-time currency precision');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_precision_immutable
BEFORE UPDATE OF source_minor_digits ON association_reward_tahawy
WHEN NEW.source_minor_digits IS NOT OLD.source_minor_digits
BEGIN
  SELECT RAISE(ABORT, 'Association TAHAWY source-time currency precision is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_precision_immutable
BEFORE UPDATE OF source_minor_digits ON referral_tree_rewards
WHEN NEW.source_minor_digits IS NOT OLD.source_minor_digits
BEGIN
  SELECT RAISE(ABORT, 'Referral Tree source-time currency precision is immutable');
END;
