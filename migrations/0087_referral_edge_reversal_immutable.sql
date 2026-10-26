-- A reversed referral ancestry edge is a terminal attribution decision.
-- Re-verification requires a new reviewed attribution record, not rewriting history.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_edge_reversed_status_immutable
BEFORE UPDATE OF status ON referral_tree_edges
WHEN OLD.status = 'reversed'
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'reversed referral ancestry is immutable; use reviewed compensating attribution');
END;
