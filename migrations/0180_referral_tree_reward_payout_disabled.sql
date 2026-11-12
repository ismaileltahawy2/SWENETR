-- Keep vertical tree rewards in held state until a separately approved,
-- evidence-backed payout and reconciliation workflow exists.
-- This mirrors the transaction-referral payout barrier introduced in migration 0150.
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
