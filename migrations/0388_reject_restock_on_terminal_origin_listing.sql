-- A terminally hidden origin listing is permanently retired. A normal restock
-- event must not be accepted against it; only a separately-created listing may
-- close the terminal stockout episode through new_listing_stock.
CREATE TRIGGER trg_stockout_terminal_origin_restock_reject
BEFORE INSERT ON merchant_product_restock_events
WHEN NEW.event_kind<>'new_listing_stock'
  AND EXISTS (
    SELECT 1 FROM stockout_referral_routes terminal
    WHERE terminal.original_product_id=NEW.product_id
      AND terminal.original_merchant_id=NEW.merchant_id
      AND terminal.canonical_product_id=NEW.canonical_product_id
      AND terminal.attempt_no=3
      AND terminal.route_status='listing_hidden'
  )
BEGIN
  SELECT RAISE(ABORT,'fresh sequenced replenishment event must use a distinct new listing after terminal hide');
END;

-- A new-listing event is valid for terminal closure only when it belongs to a
-- different listing owned by the same merchant and exact verified product.
CREATE TRIGGER trg_stockout_terminal_new_listing_restock_guard
BEFORE INSERT ON merchant_product_restock_events
WHEN NEW.event_kind='new_listing_stock'
  AND EXISTS (
    SELECT 1 FROM stockout_referral_routes terminal
    WHERE terminal.original_product_id=NEW.product_id
      AND terminal.original_merchant_id=NEW.merchant_id
      AND terminal.canonical_product_id=NEW.canonical_product_id
      AND terminal.attempt_no=3
      AND terminal.route_status='listing_hidden'
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout closure requires a distinct replacement listing');
END;
