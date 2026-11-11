-- Horizontal referral entitlements are counted per merchant + exact canonical
-- product + merchant/product restock epoch. Only committed settlement reward
-- inserts create entitlement rows; route attempts and notifications do not count.
CREATE TABLE IF NOT EXISTS stockout_horizontal_entitlements (
  id TEXT PRIMARY KEY,
  reward_id TEXT NOT NULL UNIQUE REFERENCES transaction_referral_rewards(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  beneficiary_merchant_id TEXT NOT NULL REFERENCES users(id),
  source_product_id TEXT NOT NULL REFERENCES products(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  restock_epoch INTEGER NOT NULL CHECK (restock_epoch >= 0),
  route_id TEXT NOT NULL REFERENCES stockout_referral_routes(id),
  chain_id TEXT NOT NULL REFERENCES stockout_route_chains(id),
  hop_id TEXT NOT NULL REFERENCES stockout_route_hops(id),
  order_snapshot_id TEXT NOT NULL REFERENCES stockout_route_order_snapshots(id),
  fulfillment_evidence_id TEXT NOT NULL REFERENCES stockout_route_order_fulfillment_evidence(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_stockout_horizontal_entitlement_cap
  ON stockout_horizontal_entitlements(beneficiary_merchant_id,canonical_product_id,restock_epoch);

CREATE TRIGGER IF NOT EXISTS trg_stockout_horizontal_entitlement_cap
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
      AND legacy_route.source_restock_epoch=hop.source_restock_epoch
      AND legacy_route.id=NEW.route_id
      AND hop.chain_id=NEW.chain_id
      AND hop.id=NEW.hop_id
      AND legacy_route.identity_verified=1
      AND legacy_route.original_stock_at_route=0
      AND legacy_route.confirmed_fulfilled_sales>=3
      AND legacy_route.route_status IN ('restock_notified','listing_hidden')
  )
BEGIN
  SELECT RAISE(ABORT, 'horizontal entitlement requires exact committed route evidence and must remain within three per restock epoch');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_horizontal_entitlement_immutable
BEFORE UPDATE ON stockout_horizontal_entitlements
BEGIN
  SELECT RAISE(ABORT, 'horizontal referral entitlement evidence is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_horizontal_entitlement_no_delete
BEFORE DELETE ON stockout_horizontal_entitlements
BEGIN
  SELECT RAISE(ABORT, 'horizontal referral entitlement evidence is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_requires_horizontal_entitlement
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
       AND hop.canonical_product_id=(
         SELECT canonical_product_id FROM stockout_route_chains
         WHERE id=hop.chain_id
       )
       AND legacy_route.source_restock_epoch=hop.source_restock_epoch
       AND legacy_route.identity_verified=1
       AND legacy_route.original_stock_at_route=0
       AND legacy_route.confirmed_fulfilled_sales>=3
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
  SELECT RAISE(ABORT, 'transaction referral reward exceeds the three-entitlement cap or lacks exact restock epoch proof');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_record_horizontal_entitlement
AFTER INSERT ON transaction_referral_rewards
WHEN json_valid(NEW.eligibility_snapshot)=1
  AND json_extract(NEW.eligibility_snapshot,'$.horizontalEntitlementRequired')=1
BEGIN
  INSERT INTO stockout_horizontal_entitlements
    (id,reward_id,allocation_id,order_id,beneficiary_merchant_id,
     source_product_id,canonical_product_id,restock_epoch,route_id,
     chain_id,hop_id,order_snapshot_id,fulfillment_evidence_id)
  SELECT 'horizontal-entitlement:'||NEW.id,
         NEW.id,NEW.allocation_id,NEW.order_id,NEW.beneficiary_merchant_id,
         hop.source_product_id,hop.canonical_product_id,hop.source_restock_epoch,
         legacy_route.id,hop.chain_id,hop.id,snapshot.id,evidence.id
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
  LIMIT 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_horizontal_entitlements_no_replace
BEFORE INSERT ON stockout_horizontal_entitlements
WHEN EXISTS (
  SELECT 1 FROM stockout_horizontal_entitlements existing
  WHERE existing.id=NEW.id OR existing.reward_id=NEW.reward_id
)
BEGIN
  SELECT RAISE(ABORT, 'horizontal entitlement identities cannot be replaced');
END;
