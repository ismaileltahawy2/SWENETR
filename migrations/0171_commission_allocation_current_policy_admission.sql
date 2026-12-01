-- New commission allocations must use the owner-approved 2.5% gross-sale rate
-- and the exact 50/20/20/10 split. Existing historical allocations are untouched.
-- Rate arithmetic remains enforced by 0151, split arithmetic by 0065,
-- exact integer bounds by 0083, and INSERT OR REPLACE identity protection by 0164.
CREATE TRIGGER trg_commission_allocations_current_policy_admission
BEFORE INSERT ON commission_allocations
WHEN NEW.commission_rate_basis_points IS NOT 250
  OR NEW.commission_rate_version IS NOT 'commission-rate-v2-250bp'
  OR NEW.rule_version IS NOT 'commission-split-v2-50-20-20-10'
BEGIN
  SELECT RAISE(
    ABORT,
    'new commission allocations must use the current 250bp rate and 50/20/20/10 split'
  );
END;
