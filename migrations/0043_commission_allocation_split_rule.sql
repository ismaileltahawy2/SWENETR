-- Enforce the approved 50/40/10 split at the database boundary, including
-- deterministic largest-remainder apportionment for odd commission minor units.
-- Remainder priority is project, referral, Association on ties, matching the
-- application helper in src/lib/commerce/commission-allocation.ts.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_split_rule
BEFORE INSERT ON commission_allocations
WHEN NEW.project_share_minor <>
       CAST(NEW.commission_minor * 50 / 100 AS INTEGER)
       + CASE WHEN NEW.commission_minor % 10 IN (1, 3, 5) THEN 1 ELSE 0 END
  OR NEW.referral_share_minor <>
       CAST(NEW.commission_minor * 40 / 100 AS INTEGER)
       + CASE WHEN NEW.commission_minor % 10 IN (2, 4, 7, 9) THEN 1 ELSE 0 END
  OR NEW.association_pool_minor <>
       CAST(NEW.commission_minor * 10 / 100 AS INTEGER)
       + CASE WHEN NEW.commission_minor % 10 IN (6, 7, 8, 9) THEN 1 ELSE 0 END
BEGIN
  SELECT RAISE(ABORT, 'commission allocation does not match the approved 50/40/10 split');
END;
