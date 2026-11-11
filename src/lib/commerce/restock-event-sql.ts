/**
 * Canonical inventory-event insert shared by the merchant API and SQLite
 * integration tests. Epochs are scoped to merchant + canonical product identity,
 * matching trg_product_inventory_restock_event_valid; duplicate listings must
 * never create independent restock histories.
 */
export const INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL = `
  INSERT INTO product_inventory_restock_events
    (id,product_id,merchant_id,actor_user_id,canonical_product_id,
     previous_stock,quantity_added,resulting_stock,event_kind,
     restock_epoch,idempotency_key)
  SELECT ?,p.id,p.owner_id,?,p.canonical_product_id,
         p.stock,?,p.stock+?,
         CASE WHEN p.stock=0 THEN 'restock_epoch_started'
              ELSE 'inventory_replenished' END,
         CASE WHEN p.stock=0 THEN
           COALESCE((SELECT MAX(prior.restock_epoch)
                     FROM product_inventory_restock_events prior
                     WHERE prior.merchant_id=p.owner_id
                       AND prior.canonical_product_id IS p.canonical_product_id),0)+1
         ELSE
           COALESCE((SELECT MAX(prior.restock_epoch)
                     FROM product_inventory_restock_events prior
                     WHERE prior.merchant_id=p.owner_id
                       AND prior.canonical_product_id IS p.canonical_product_id),0)
         END,?
  FROM products p
  WHERE p.id=? AND p.owner_id=?
    AND p.status='active' AND p.deleted_at IS NULL
    AND p.stock+?<=1000000
`;
