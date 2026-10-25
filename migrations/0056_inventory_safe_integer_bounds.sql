-- Inventory counts are handled as JavaScript Number values in commerce APIs.
-- Bound them to exact integers just like money so SQL writes cannot create stock
-- or order quantities that the runtime cannot safely compare or decrement.
CREATE TRIGGER IF NOT EXISTS trg_products_stock_safe_insert
BEFORE INSERT ON products
WHEN typeof(NEW.stock) <> 'integer'
  OR NEW.stock < 0
  OR NEW.stock > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'product stock must be an exact safe integer');
END;

CREATE TRIGGER IF NOT EXISTS trg_products_stock_safe_update
BEFORE UPDATE OF stock ON products
WHEN typeof(NEW.stock) <> 'integer'
  OR NEW.stock < 0
  OR NEW.stock > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'product stock must be an exact safe integer');
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_quantity_safe_insert
BEFORE INSERT ON orders
WHEN typeof(NEW.quantity) <> 'integer'
  OR NEW.quantity < 1
  OR NEW.quantity > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'order quantity must be an exact safe integer');
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_quantity_safe_update
BEFORE UPDATE OF quantity ON orders
WHEN typeof(NEW.quantity) <> 'integer'
  OR NEW.quantity < 1
  OR NEW.quantity > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'order quantity must be an exact safe integer');
END;
