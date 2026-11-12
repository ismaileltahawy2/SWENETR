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
                FROM stockout_route_legacy_hop_links legacy_link
                WHERE legacy_link.chain_id=entitlement.chain_id
                  AND legacy_link.hop_id=entitlement.hop_id
                  AND legacy_link.route_id=entitlement.route_id
              )
              AND EXISTS (
                SELECT 1
                FROM stockout_route_legacy_hop_links legacy_link
                WHERE legacy_link.chain_id=entitlement.chain_id
                  AND legacy_link.hop_id=entitlement.hop_id
                  AND legacy_link.route_id=entitlement.route_id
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
