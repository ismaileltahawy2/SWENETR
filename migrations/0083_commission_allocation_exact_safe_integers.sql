-- Commission allocations are immutable monetary snapshots. Enforce exact integer minor
-- units before split arithmetic so SQLite REAL coercion cannot validate fractional money
-- or values outside JavaScript's exact integer range.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_amounts_exact_safe_integers
BEFORE INSERT ON commission_allocations
WHEN typeof(NEW.gross_minor) <> 'integer'
  OR typeof(NEW.commission_minor) <> 'integer'
  OR typeof(NEW.project_share_minor) <> 'integer'
  OR typeof(NEW.referral_share_minor) <> 'integer'
  OR typeof(NEW.association_pool_minor) <> 'integer'
  OR typeof(NEW.referral_tree_share_minor) <> 'integer'
  OR typeof(NEW.transaction_referral_share_minor) <> 'integer'
  OR NEW.gross_minor <= 0
  OR NEW.gross_minor > 9007199254740991
  OR NEW.commission_minor < 0
  OR NEW.commission_minor > 9007199254740991
  OR NEW.project_share_minor < 0
  OR NEW.project_share_minor > 9007199254740991
  OR NEW.referral_share_minor < 0
  OR NEW.referral_share_minor > 9007199254740991
  OR NEW.association_pool_minor < 0
  OR NEW.association_pool_minor > 9007199254740991
  OR NEW.referral_tree_share_minor < 0
  OR NEW.referral_tree_share_minor > 9007199254740991
  OR NEW.transaction_referral_share_minor < 0
  OR NEW.transaction_referral_share_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'commission allocation amounts must be exact safe integer minor-unit amounts');
END;
