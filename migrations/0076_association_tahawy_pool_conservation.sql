-- Strengthen the TAHAWY Association reward boundary: bind the reward to a
-- fulfilled order and the allocation's exact v2 pool, and cap aggregate rewards
-- at the immutable TAHAWY pool. Per-merchant equal-split calculation remains a
-- trusted server responsibility; this trigger prevents pool over-allocation.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_pool_conservation
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id = a.order_id
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
    AND a.rule_version = NEW.rule_version
    AND o.status = 'fulfilled'
    AND o.currency = NEW.currency
    AND a.association_share_tahawy IS NOT NULL
    AND length(a.association_share_tahawy) > 0
    AND a.association_share_tahawy NOT GLOB '*[^0-9]*'
    AND CAST(a.association_share_tahawy AS INTEGER) >=
      CAST(NEW.amount_tahawy AS INTEGER) +
      COALESCE((
        SELECT SUM(CAST(existing.amount_tahawy AS INTEGER))
        FROM association_reward_tahawy existing
        WHERE existing.allocation_id = NEW.allocation_id
      ), 0)
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association rewards must fit the fulfilled order allocation pool');
END;
