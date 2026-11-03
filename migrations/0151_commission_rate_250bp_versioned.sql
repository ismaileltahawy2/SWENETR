-- Owner-approved 2.5% gross-sale commission rate for new order allocations.
-- Historical rows retain the 1% default/version and are never recalculated.
-- Rate version is independent of the 50/20/20/10 component-split version.
ALTER TABLE commission_allocations
  ADD COLUMN commission_rate_basis_points INTEGER NOT NULL DEFAULT 100
  CHECK (commission_rate_basis_points IN (100, 250));

ALTER TABLE commission_allocations
  ADD COLUMN commission_rate_version TEXT NOT NULL DEFAULT 'commission-rate-v1-100bp'
  CHECK (commission_rate_version IN (
    'commission-rate-v1-100bp',
    'commission-rate-v2-250bp'
  ));

CREATE TRIGGER trg_commission_allocation_rate_snapshot_matches_fee
BEFORE INSERT ON commission_allocations
WHEN
  (NEW.commission_rate_version = 'commission-rate-v1-100bp'
    AND NEW.commission_rate_basis_points <> 100)
  OR
  (NEW.commission_rate_version = 'commission-rate-v2-250bp'
    AND NEW.commission_rate_basis_points <> 250)
  OR
  NEW.commission_minor <>
    (
      (NEW.gross_minor / 10000) * NEW.commission_rate_basis_points
      + CAST(((NEW.gross_minor % 10000) * NEW.commission_rate_basis_points + 5000) / 10000 AS INTEGER)
    )
BEGIN
  SELECT RAISE(ABORT, 'commission amount must match its immutable versioned gross-sale rate');
END;

CREATE TRIGGER trg_commission_allocation_rate_snapshot_immutable
BEFORE UPDATE OF commission_rate_basis_points, commission_rate_version
ON commission_allocations
WHEN NEW.commission_rate_basis_points IS NOT OLD.commission_rate_basis_points
  OR NEW.commission_rate_version IS NOT OLD.commission_rate_version
BEGIN
  SELECT RAISE(ABORT, 'commission rate snapshot is immutable');
END;
