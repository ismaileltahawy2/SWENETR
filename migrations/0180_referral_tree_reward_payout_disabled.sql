-- Migration 0066 already installed these two payout gates with the same
-- trigger names. Replace them explicitly so this migration is valid under
-- lexical full-history replay instead of attempting duplicate CREATE TRIGGER.
-- The resulting policy remains fail-closed until reviewed payout proof and
-- reconciliation controls exist.
DROP TRIGGER IF EXISTS trg_referral_tree_reward_no_payout_insert;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_no_payout_update;

CREATE TRIGGER trg_referral_tree_reward_no_payout_insert
BEFORE INSERT ON referral_tree_rewards
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN
  SELECT RAISE(ABORT, 'referral tree payout is disabled until payout proof and reconciliation controls pass');
END;

CREATE TRIGGER trg_referral_tree_reward_no_payout_update
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN
  SELECT RAISE(ABORT, 'referral tree payout is disabled until payout proof and reconciliation controls pass');
END;
