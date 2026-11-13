-- Enforce the same three-real-sales source eligibility at the persistence boundary
-- for every appended route hop. Counts span all listings owned by the source merchant
-- that share the exact canonical product identity, matching the server command.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hop_requires_three_fulfilled_sales
BEFORE INSERT ON stockout_route_hops
WHEN (
  SELECT COUNT(*)
  FROM orders o
  WHERE o.merchant_id = NEW.source_merchant_id
    AND o.canonical_product_id = NEW.canonical_product_id
    AND o.status = 'fulfilled'
) < 3
BEGIN
  SELECT RAISE(ABORT, 'stockout route hop requires three real fulfilled sales of the exact canonical product');
END;
