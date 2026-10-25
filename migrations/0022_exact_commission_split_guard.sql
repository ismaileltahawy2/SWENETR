-- Enforce the approved 50/40/10 largest-remainder split at the database boundary.
-- Use quotient/remainder arithmetic to avoid multiplying a potentially large commission
-- amount by a weight before division.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_exact_50_40_10
BEFORE INSERT ON commission_allocations
WHEN NEW.commission_minor <> (NEW.gross_minor / 100) + CASE WHEN NEW.gross_minor % 100 >= 50 THEN 1 ELSE 0 END
  OR NOT EXISTS (
  WITH shares(bucket, weight, priority, base_amount, remainder) AS (
    SELECT 'project', 50, 0,
      (NEW.commission_minor / 100) * 50 + ((NEW.commission_minor % 100) * 50) / 100,
      ((NEW.commission_minor % 100) * 50) % 100
    UNION ALL
    SELECT 'referral', 40, 1,
      (NEW.commission_minor / 100) * 40 + ((NEW.commission_minor % 100) * 40) / 100,
      ((NEW.commission_minor % 100) * 40) % 100
    UNION ALL
    SELECT 'association', 10, 2,
      (NEW.commission_minor / 100) * 10 + ((NEW.commission_minor % 100) * 10) / 100,
      ((NEW.commission_minor % 100) * 10) % 100
  ),
  ranked AS (
    SELECT bucket, base_amount,
      (SELECT COUNT(*) FROM shares other
       WHERE other.remainder > shares.remainder
          OR (other.remainder = shares.remainder AND other.priority < shares.priority)
      ) AS remainder_rank,
      NEW.commission_minor - (SELECT SUM(base_amount) FROM shares) AS leftover
    FROM shares
  )
  SELECT 1
  FROM ranked
  GROUP BY leftover
  HAVING SUM(CASE WHEN bucket = 'project' AND NEW.project_share_minor = base_amount + CASE WHEN leftover > remainder_rank THEN 1 ELSE 0 END THEN 1 ELSE 0 END)
       + SUM(CASE WHEN bucket = 'referral' AND NEW.referral_share_minor = base_amount + CASE WHEN leftover > remainder_rank THEN 1 ELSE 0 END THEN 1 ELSE 0 END)
       + SUM(CASE WHEN bucket = 'association' AND NEW.association_pool_minor = base_amount + CASE WHEN leftover > remainder_rank THEN 1 ELSE 0 END THEN 1 ELSE 0 END) = 3
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must follow the exact 50/40/10 largest-remainder split');
END;
