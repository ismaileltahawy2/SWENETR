-- Tighten the epoch entitlement proof at the database boundary:
-- require exact legacy-route/hop identity and independently bound the stored
-- fulfilled-sales snapshot to persisted fulfilled orders.
DROP TRIGGER IF EXISTS trg_stockout_horizontal_entitlement_cap;
CREATE TRIGGER trg_stockout_horizontal_entitlement_cap
BEFORE INSERT ON stockout_horizontal_entitlements
WHEN
  (SELECT COUNT(*) FROM stockout_horizontal_entitlements existing
   WHERE existing.beneficiary_merchant_id=NEW.beneficiary_merchant_id
     AND existing.canonical_product_id=NEW.canonical_product_id
     AND existing.restock_epoch=NEW.restock_epoch) >= 3
  OR NOT EXISTS (
    SELECT 1
    FROM transaction_referral_rewards reward
    JOIN stockout_route_order_fulfillment_evidence evidence
      ON evidence.allocation_id=reward.allocation_id
     AND evidence.order_id=reward.order_id
     AND evidence.id=NEW.fulfillment_evidence_id
    JOIN stockout_route_order_snapshots snapshot
      ON snapshot.id=evidence.snapshot_id
     AND snapshot.order_id=evidence.order_id
     AND snapshot.id=NEW.order_snapshot_id
    JOIN stockout_route_order_snapshot_hops snapshot_hop
      ON snapshot_hop.snapshot_id=snapshot.id
     AND snapshot_hop.order_id=snapshot.order_id
     AND snapshot_hop.chain_id=snapshot.chain_id
     AND snapshot_hop.hop_id=NEW.hop_id
    JOIN stockout_route_hops hop
      ON hop.id=snapshot_hop.hop_id
     AND hop.chain_id=snapshot_hop.chain_id
    JOIN stockout_route_legacy_hop_links legacy_link
      ON legacy_link.chain_id=hop.chain_id AND legacy_link.hop_id=hop.id
    JOIN stockout_referral_routes legacy_route
      ON legacy_route.id=legacy_link.route_id
    WHERE reward.id=NEW.reward_id
      AND reward.allocation_id=NEW.allocation_id
      AND reward.order_id=NEW.order_id
      AND reward.beneficiary_merchant_id=NEW.beneficiary_merchant_id
      AND hop.source_merchant_id=NEW.beneficiary_merchant_id
      AND hop.source_product_id=NEW.source_product_id
      AND hop.canonical_product_id=NEW.canonical_product_id
      AND hop.source_restock_epoch=NEW.restock_epoch
      AND legacy_route.id=NEW.route_id
      AND legacy_route.original_product_id=hop.source_product_id
      AND legacy_route.original_merchant_id=hop.source_merchant_id
      AND legacy_route.receiving_product_id=hop.receiving_product_id
      AND legacy_route.receiving_merchant_id=hop.receiving_merchant_id
      AND legacy_route.canonical_product_id=hop.canonical_product_id
      AND legacy_route.manufacturing_year=hop.manufacturing_year
      AND legacy_route.source_restock_epoch=hop.source_restock_epoch
      AND legacy_route.identity_verified=1
      AND legacy_route.original_stock_at_route=0
      AND legacy_route.confirmed_fulfilled_sales>=3
      AND legacy_route.confirmed_fulfilled_sales<=(
        SELECT COUNT(*) FROM orders completed
        WHERE completed.merchant_id=hop.source_merchant_id
          AND completed.status='fulfilled'
          AND completed.canonical_product_id=hop.canonical_product_id
      )
      AND legacy_route.route_status IN ('restock_notified','listing_hidden')
  )
BEGIN
  SELECT RAISE(ABORT, 'horizontal entitlement requires exact route and fulfilled-sales proof within the three-entitlement epoch cap');
END;

DROP TRIGGER IF EXISTS trg_transaction_referral_reward_requires_horizontal_entitlement;
CREATE TRIGGER trg_transaction_referral_reward_requires_horizontal_entitlement
BEFORE INSERT ON transaction_referral_rewards
WHEN json_valid(NEW.eligibility_snapshot)=1
  AND json_extract(NEW.eligibility_snapshot,'$.horizontalEntitlementRequired')=1
  AND (
    (SELECT COUNT(*)
     FROM stockout_route_order_fulfillment_evidence evidence
     JOIN stockout_route_order_snapshots snapshot
       ON snapshot.id=evidence.snapshot_id AND snapshot.order_id=evidence.order_id
     JOIN stockout_route_order_snapshot_hops snapshot_hop
       ON snapshot_hop.snapshot_id=snapshot.id
      AND snapshot_hop.order_id=snapshot.order_id
      AND snapshot_hop.chain_id=snapshot.chain_id
     JOIN stockout_route_hops hop
       ON hop.id=snapshot_hop.hop_id AND hop.chain_id=snapshot_hop.chain_id
     JOIN stockout_route_legacy_hop_links legacy_link
       ON legacy_link.chain_id=hop.chain_id AND legacy_link.hop_id=hop.id
     JOIN stockout_referral_routes legacy_route
       ON legacy_route.id=legacy_link.route_id
     WHERE evidence.allocation_id=NEW.allocation_id
       AND evidence.order_id=NEW.order_id
       AND hop.source_merchant_id=NEW.beneficiary_merchant_id
       AND hop.source_restock_epoch IS NOT NULL
       AND legacy_route.original_product_id=hop.source_product_id
       AND legacy_route.original_merchant_id=hop.source_merchant_id
       AND legacy_route.receiving_product_id=hop.receiving_product_id
       AND legacy_route.receiving_merchant_id=hop.receiving_merchant_id
       AND legacy_route.canonical_product_id=hop.canonical_product_id
       AND legacy_route.manufacturing_year=hop.manufacturing_year
       AND legacy_route.source_restock_epoch=hop.source_restock_epoch
       AND legacy_route.identity_verified=1
       AND legacy_route.original_stock_at_route=0
       AND legacy_route.confirmed_fulfilled_sales>=3
       AND legacy_route.confirmed_fulfilled_sales<=(
         SELECT COUNT(*) FROM orders completed
         WHERE completed.merchant_id=hop.source_merchant_id
           AND completed.status='fulfilled'
           AND completed.canonical_product_id=hop.canonical_product_id
       )
       AND legacy_route.route_status IN ('restock_notified','listing_hidden')
    ) <> 1
    OR (SELECT COUNT(*)
        FROM stockout_horizontal_entitlements existing
        JOIN stockout_route_order_fulfillment_evidence evidence
          ON evidence.allocation_id=NEW.allocation_id AND evidence.order_id=NEW.order_id
        JOIN stockout_route_order_snapshots snapshot
          ON snapshot.id=evidence.snapshot_id AND snapshot.order_id=evidence.order_id
        JOIN stockout_route_order_snapshot_hops snapshot_hop
          ON snapshot_hop.snapshot_id=snapshot.id AND snapshot_hop.order_id=snapshot.order_id
        JOIN stockout_route_hops hop
          ON hop.id=snapshot_hop.hop_id AND hop.chain_id=snapshot_hop.chain_id
        WHERE hop.source_merchant_id=NEW.beneficiary_merchant_id
          AND existing.beneficiary_merchant_id=hop.source_merchant_id
          AND existing.canonical_product_id=hop.canonical_product_id
          AND existing.restock_epoch=hop.source_restock_epoch
       ) >= 3
  )
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward exceeds the three-entitlement cap or lacks exact restock epoch and sales proof');
END;
