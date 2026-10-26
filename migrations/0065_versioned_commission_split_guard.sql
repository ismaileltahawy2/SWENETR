-- Replace the legacy split guard with a version-aware guard.
-- Historical 50/40/10 allocations retain their original rule; new v2 rows
-- must match exact largest-remainder 50/20/20/10 apportionment.
DROP TRIGGER IF EXISTS trg_commission_allocation_split_rule;

CREATE TRIGGER trg_commission_allocation_split_rule
BEFORE INSERT ON commission_allocations
WHEN
  (
    NEW.rule_version = 'commission-split-v1-50-40-10'
    AND (
      NEW.project_share_minor <>
        CAST(NEW.commission_minor * 50 / 100 AS INTEGER)
        + CASE WHEN NEW.commission_minor % 10 IN (1, 3, 5) THEN 1 ELSE 0 END
      OR NEW.referral_share_minor <>
        CAST(NEW.commission_minor * 40 / 100 AS INTEGER)
        + CASE WHEN NEW.commission_minor % 10 IN (2, 4, 7, 9) THEN 1 ELSE 0 END
      OR NEW.association_pool_minor <>
        CAST(NEW.commission_minor * 10 / 100 AS INTEGER)
        + CASE WHEN NEW.commission_minor % 10 IN (6, 7, 8, 9) THEN 1 ELSE 0 END
    )
  )
  OR
  (
    NEW.rule_version = 'commission-split-v2-50-20-20-10'
    AND NOT EXISTS (
      WITH weights(component_order, weight) AS (
        VALUES (0, 50), (1, 20), (2, 20), (3, 10)
      ),
      parts AS (
        SELECT
          weights.component_order,
          weights.weight,
          CAST(NEW.commission_minor * weights.weight / 100 AS INTEGER) AS base_amount,
          (NEW.commission_minor * weights.weight) % 100 AS remainder,
          NEW.commission_minor AS commission_minor
        FROM weights
      ),
      ranked AS (
        SELECT
          component_order,
          base_amount,
          ROW_NUMBER() OVER (ORDER BY remainder DESC, component_order ASC) AS remainder_rank,
          commission_minor - SUM(base_amount) OVER () AS remainder_units
        FROM parts
      ),
      expected AS (
        SELECT
          MAX(CASE WHEN component_order = 0 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS project_share,
          MAX(CASE WHEN component_order = 1 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS tree_share,
          MAX(CASE WHEN component_order = 2 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS transaction_share,
          MAX(CASE WHEN component_order = 3 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS association_share
        FROM ranked
      )
      SELECT 1 FROM expected
      WHERE NEW.project_share_minor = expected.project_share
        AND NEW.referral_tree_share_minor = expected.tree_share
        AND NEW.transaction_referral_share_minor = expected.transaction_share
        AND NEW.referral_share_minor = expected.tree_share + expected.transaction_share
        AND NEW.association_pool_minor = expected.association_share
    )
  )
  OR NEW.rule_version NOT IN (
    'commission-split-v1-50-40-10',
    'commission-split-v2-50-20-20-10'
  )
BEGIN
  SELECT RAISE(ABORT, 'commission allocation does not match its versioned fixed split');
END;
