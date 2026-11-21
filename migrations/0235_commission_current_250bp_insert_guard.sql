-- Enforce the sole owner-approved rate for every allocation created after this migration.
-- Existing 100bp rows are immutable historical records; this trigger is INSERT-only
-- and never rewrites or relabels any existing allocation.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_current_policy_only
BEFORE INSERT ON commission_allocations
WHEN NEW.commission_rate_basis_points <> 250
  OR NEW.commission_rate_version <> 'commission-rate-v2-250bp'
  OR NEW.commission_minor <>
    CAST((NEW.gross_minor * 250 + 5000) / 10000 AS INTEGER)
  OR NEW.rule_version <> 'commission-split-v2-50-20-20-10'
BEGIN
  SELECT RAISE(ABORT, 'new commission allocations must use the current 250bp and 50/20/20/10 policy');
END;
