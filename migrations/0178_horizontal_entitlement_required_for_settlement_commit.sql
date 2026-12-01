-- A v2 settlement cannot commit a horizontal reward unless its durable
-- restock-epoch entitlement row was created in the same atomic batch.
-- This is a second line of defense behind the reward AFTER INSERT trigger:
-- a missing, disabled, or drifted trigger must fail the whole settlement batch.
CREATE TRIGGER IF NOT EXISTS trg_referral_settlement_requires_horizontal_entitlements
BEFORE UPDATE OF status ON commission_referral_settlements
WHEN OLD.status='preparing'
  AND NEW.status='committed'
  AND EXISTS (
    SELECT 1
    FROM transaction_referral_rewards reward
    WHERE reward.allocation_id=NEW.allocation_id
      AND reward.order_id=NEW.order_id
      AND CASE
        WHEN json_valid(reward.eligibility_snapshot)=1 THEN NOT (
          json_extract(reward.eligibility_snapshot,'$.horizontalEntitlementRequired')=1
          AND (SELECT COUNT(*)
               FROM json_each(reward.eligibility_snapshot,'$.routeParticipants') participant
               WHERE json_extract(participant.value,'$.originalMerchantId')=reward.beneficiary_merchant_id)=1
          AND EXISTS (
            SELECT 1
            FROM stockout_horizontal_entitlements entitlement
            WHERE entitlement.reward_id=reward.id
              AND entitlement.allocation_id=reward.allocation_id
              AND entitlement.order_id=reward.order_id
              AND entitlement.beneficiary_merchant_id=reward.beneficiary_merchant_id
              AND EXISTS (
                SELECT 1
                FROM stockout_route_order_fulfillment_evidence evidence
                JOIN stockout_route_order_snapshots snapshot
                  ON snapshot.id=evidence.snapshot_id
                 AND snapshot.order_id=evidence.order_id
                JOIN stockout_route_order_snapshot_hops snapshot_hop
                  ON snapshot_hop.snapshot_id=snapshot.id
                 AND snapshot_hop.order_id=snapshot.order_id
                 AND snapshot_hop.chain_id=snapshot.chain_id
                JOIN stockout_route_hops hop
                  ON hop.id=snapshot_hop.hop_id
                 AND hop.chain_id=snapshot_hop.chain_id
                 AND hop.sequence_no=snapshot_hop.sequence_no
                JOIN stockout_route_legacy_hop_links legacy_link
                  ON legacy_link.chain_id=hop.chain_id
                 AND legacy_link.hop_id=hop.id
                JOIN stockout_referral_routes legacy_route
                  ON legacy_route.id=legacy_link.route_id
                WHERE evidence.id=entitlement.fulfillment_evidence_id
                  AND evidence.allocation_id=reward.allocation_id
                  AND evidence.order_id=reward.order_id
                  AND evidence.snapshot_id=entitlement.order_snapshot_id
                  AND snapshot.chain_id=entitlement.chain_id
                  AND snapshot_hop.hop_id=entitlement.hop_id
                  AND hop.source_merchant_id=entitlement.beneficiary_merchant_id
                  AND hop.source_product_id=entitlement.source_product_id
                  AND hop.canonical_product_id=entitlement.canonical_product_id
                  AND hop.source_restock_epoch=entitlement.restock_epoch
                  AND legacy_route.id=entitlement.route_id
                  AND legacy_route.original_merchant_id=hop.source_merchant_id
                  AND legacy_route.original_product_id=hop.source_product_id
                  AND legacy_route.receiving_merchant_id=hop.receiving_merchant_id
                  AND legacy_route.receiving_product_id=hop.receiving_product_id
                  AND legacy_route.canonical_product_id=hop.canonical_product_id
                  AND legacy_route.manufacturing_year=hop.manufacturing_year
                  AND legacy_route.source_restock_epoch=hop.source_restock_epoch
                  AND legacy_route.identity_verified=1
                  AND legacy_route.original_stock_at_route=0
                  AND legacy_route.confirmed_fulfilled_sales>=3
                  AND legacy_route.route_status IN ('restock_notified','listing_hidden')
              )
              AND EXISTS (
                SELECT 1
                FROM json_each(reward.eligibility_snapshot,'$.routeParticipants') participant
                WHERE json_extract(participant.value,'$.originalMerchantId')=reward.beneficiary_merchant_id
                  AND json_extract(participant.value,'$.orderId')=reward.order_id
                  AND json_extract(participant.value,'$.allocationId')=reward.allocation_id
                  AND json_extract(participant.value,'$.legacyRouteId')=entitlement.route_id
                  AND json_extract(participant.value,'$.sourceProductId')=entitlement.source_product_id
                  AND json_extract(participant.value,'$.canonicalProductId')=entitlement.canonical_product_id
                  AND json_extract(participant.value,'$.sourceRestockEpoch')=entitlement.restock_epoch
                  AND json_extract(participant.value,'$.chainId')=entitlement.chain_id
                  AND json_extract(participant.value,'$.hopId')=entitlement.hop_id
                  AND json_extract(participant.value,'$.sequenceNo')=(SELECT snapshot_hop.sequence_no
                    FROM stockout_route_order_snapshot_hops snapshot_hop
                    WHERE snapshot_hop.snapshot_id=entitlement.order_snapshot_id
                      AND snapshot_hop.order_id=reward.order_id
                      AND snapshot_hop.chain_id=entitlement.chain_id
                      AND snapshot_hop.hop_id=entitlement.hop_id)
                  AND json_extract(participant.value,'$.orderSnapshotId')=entitlement.order_snapshot_id
                  AND json_extract(participant.value,'$.fulfillmentEvidenceId')=entitlement.fulfillment_evidence_id
              )
          )
        )
        ELSE 1
      END
  )
BEGIN
  SELECT RAISE(ABORT, 'referral settlement cannot commit without the exact horizontal restock-epoch entitlement for every transaction reward');
END;
