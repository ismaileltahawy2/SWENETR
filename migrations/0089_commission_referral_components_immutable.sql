-- The split's two referral subcomponents are financial snapshot facts too.
-- Earlier immutable guards covered the aggregate referral share but omitted these
-- later-added columns; prevent rewriting either subcomponent after allocation.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_referral_components_immutable
BEFORE UPDATE OF referral_tree_share_minor, transaction_referral_share_minor ON commission_allocations
WHEN NEW.referral_tree_share_minor IS NOT OLD.referral_tree_share_minor
  OR NEW.transaction_referral_share_minor IS NOT OLD.transaction_referral_share_minor
BEGIN
  SELECT RAISE(ABORT, 'commission allocation referral components are immutable');
END;
