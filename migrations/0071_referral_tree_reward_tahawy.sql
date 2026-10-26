-- Preserve exact TAHAWY shares for verified registration-tree beneficiaries.
ALTER TABLE referral_tree_rewards ADD COLUMN amount_tahawy TEXT NOT NULL DEFAULT '0'
  CHECK (length(amount_tahawy) > 0 AND amount_tahawy NOT GLOB '*[^0-9]*');

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_tahawy_amount_immutable
BEFORE UPDATE OF amount_tahawy ON referral_tree_rewards
BEGIN SELECT RAISE(ABORT, 'referral tree TAHAWY entitlement is immutable'); END;
