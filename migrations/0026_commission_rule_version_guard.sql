-- Every new allocation must identify the exact approved calculation contract.
-- Amount checks alone are insufficient if a row claims an unknown/stale rule version.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_rule_version_guard
BEFORE INSERT ON commission_allocations
WHEN NEW.rule_version <> 'commission-split-v1-50-40-10'
BEGIN
  SELECT RAISE(ABORT, 'commission allocation rule version is not approved');
END;
