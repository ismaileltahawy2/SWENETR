-- Referral Tree terminal transitions remain blocked until a source-family
-- compensation writer can prove owner/delegate authorization, append-only
-- compensation facts, exact conservation and atomic readback. Existing terminal
-- rows are preserved; this guard applies only to new transitions.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_no_unreviewed_terminal_update
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN NEW.status IN ('cancelled','reversed')
 AND OLD.status IS NOT NEW.status
BEGIN
  SELECT RAISE(ABORT, 'referral tree rewards cannot be cancelled or reversed before reviewed compensation controls exist');
END;
