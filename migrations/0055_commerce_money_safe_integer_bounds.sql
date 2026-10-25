-- Commerce handlers use JavaScript Number for product/order/commission money.
-- Keep persisted integer minor units within Number's exact integer range so a
-- direct SQL write cannot create a ledger amount the application cannot represent.
CREATE TRIGGER IF NOT EXISTS trg_products_minor_amount_safe_insert
BEFORE INSERT ON products
WHEN typeof(NEW.price_minor) <> 'integer'
  OR NEW.price_minor < 0
  OR NEW.price_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'product price must be an exact safe integer in minor units');
END;

CREATE TRIGGER IF NOT EXISTS trg_products_minor_amount_safe_update
BEFORE UPDATE OF price_minor ON products
WHEN typeof(NEW.price_minor) <> 'integer'
  OR NEW.price_minor < 0
  OR NEW.price_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'product price must be an exact safe integer in minor units');
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_minor_amount_safe_insert
BEFORE INSERT ON orders
WHEN typeof(NEW.unit_price_minor) <> 'integer'
  OR NEW.unit_price_minor < 0
  OR NEW.unit_price_minor > 9007199254740991
  OR typeof(NEW.total_minor) <> 'integer'
  OR NEW.total_minor < 0
  OR NEW.total_minor > 9007199254740991
  OR typeof(NEW.commission_basis_minor) <> 'integer'
  OR NEW.commission_basis_minor < 0
  OR NEW.commission_basis_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'order money fields must be exact safe integers in minor units');
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_minor_amount_safe_update
BEFORE UPDATE OF unit_price_minor, total_minor, commission_basis_minor ON orders
WHEN typeof(NEW.unit_price_minor) <> 'integer'
  OR NEW.unit_price_minor < 0
  OR NEW.unit_price_minor > 9007199254740991
  OR typeof(NEW.total_minor) <> 'integer'
  OR NEW.total_minor < 0
  OR NEW.total_minor > 9007199254740991
  OR typeof(NEW.commission_basis_minor) <> 'integer'
  OR NEW.commission_basis_minor < 0
  OR NEW.commission_basis_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'order money fields must be exact safe integers in minor units');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_minor_amount_safe_insert
BEFORE INSERT ON commission_allocations
WHEN typeof(NEW.gross_minor) <> 'integer'
  OR NEW.gross_minor < 0 OR NEW.gross_minor > 9007199254740991
  OR typeof(NEW.commission_minor) <> 'integer'
  OR NEW.commission_minor < 0 OR NEW.commission_minor > 9007199254740991
  OR typeof(NEW.project_share_minor) <> 'integer'
  OR NEW.project_share_minor < 0 OR NEW.project_share_minor > 9007199254740991
  OR typeof(NEW.referral_share_minor) <> 'integer'
  OR NEW.referral_share_minor < 0 OR NEW.referral_share_minor > 9007199254740991
  OR typeof(NEW.association_pool_minor) <> 'integer'
  OR NEW.association_pool_minor < 0 OR NEW.association_pool_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'commission allocation amounts must be exact safe integers in minor units');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_minor_amount_safe_insert
BEFORE INSERT ON association_pool_rewards
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor < 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'Association reward amount must be an exact safe integer in minor units');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_minor_amount_safe_insert
BEFORE INSERT ON commission_reserves
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor < 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'commission reserve amount must be an exact safe integer in minor units');
END;
