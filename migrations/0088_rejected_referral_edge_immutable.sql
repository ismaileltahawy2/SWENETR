-- Rejected referral ancestry is also a terminal review decision. A changed
-- attribution must be recorded as a new reviewed record, not by reopening it.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_edge_rejected_status_immutable
BEFORE UPDATE OF status ON referral_tree_edges
WHEN OLD.status = 'rejected'
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'rejected referral ancestry is immutable; use a new reviewed attribution');
END;
