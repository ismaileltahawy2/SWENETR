-- Enforce the server command's three-real-sales rule for both ends of every hop.
-- Counts span all listings owned by each merchant with the exact canonical identity.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hop_requires_three_fulfilled_sales
BEFORE INSERT ON stockout_route_hops
WHEN (
  SELECT COUNT(*)
  FROM orders o
  WHERE o.merchant_id = NEW.source_merchant_id
    AND o.canonical_product_id = NEW.canonical_product_id
    AND o.status = 'fulfilled'
) < 3
OR (
  SELECT COUNT(*)
  FROM orders o
  WHERE o.merchant_id = NEW.receiving_merchant_id
    AND o.canonical_product_id = NEW.canonical_product_id
    AND o.status = 'fulfilled'
) < 3
BEGIN
  SELECT RAISE(ABORT, 'stockout route hop requires three real fulfilled sales of the exact canonical product for both source and receiving merchants');
END;
