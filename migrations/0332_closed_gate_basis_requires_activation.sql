-- A modern idempotent gate-OFF order may not materialize its commission basis.
-- Migration 0310 retained a one-time zero -> gross initialization exception for
-- legacy rows without an idempotency key. Migration 0316 later standardized zero
-- as the sentinel for modern idempotent gate-OFF orders. Preserve that legacy
-- compatibility path, but reject basis mutation on a persisted idempotent order
-- while commission_snapshot_required remains OFF.
-- The only modern transition is the validated same-order 0 -> 1 activation in
-- migrations 0305/0310, which checks the original commercial, currency, policy,
-- payer and TAHAWY snapshots before permitting the basis to become total_minor.

CREATE TRIGGER trg_orders_closed_gate_basis_requires_activation
BEFORE UPDATE OF commission_basis_minor ON orders
WHEN OLD.commission_snapshot_required=0
  AND NEW.commission_snapshot_required=0
  AND OLD.idempotency_key IS NOT NULL
  AND NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
BEGIN
  SELECT RAISE(ABORT,'idempotent gate-OFF commission basis must remain the zero sentinel until validated same-order activation');
END;
