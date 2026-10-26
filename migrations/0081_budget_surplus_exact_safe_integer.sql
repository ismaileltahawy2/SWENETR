-- Budget Surplus is a minor-unit ledger: amounts must be exact, positive safe integers.
-- SQLite INTEGER affinity alone still permits fractional REAL values and 64-bit integers
-- beyond JavaScript's exact integer range, which can corrupt accounting at API boundaries.
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_amount_exact_safe_integer
BEFORE INSERT ON budget_surplus_entries
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor <= 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus amount must be a positive safe integer minor-unit amount');
END;
