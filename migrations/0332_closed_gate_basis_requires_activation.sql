-- A gate-closed order may not materialize its commission basis while remaining OFF.
-- Migration 0310 retained a legacy 0 -> gross initialization exception for rows
-- with commission_snapshot_required=0. Migration 0316 later standardized zero
-- as the closed-gate sentinel, making that exception indistinguishable from a
-- current OFF order and allowing its snapshotless state to become inconsistent.
-- New and legacy rows must now use the validated same-order 0 -> 1 activation
-- boundary in 0305/0310; never fill the basis separately while the gate is OFF.

CREATE TRIGGER trg_orders_closed_gate_basis_requires_activation
BEFORE UPDATE OF commission_basis_minor ON orders
WHEN OLD.commission_snapshot_required=0
  AND NEW.commission_snapshot_required=0
  AND NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
BEGIN
  SELECT RAISE(ABORT,'closed-gate order commission basis must remain snapshotless until validated same-order activation');
END;
