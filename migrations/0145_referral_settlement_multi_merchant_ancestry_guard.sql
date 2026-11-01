-- Replace the single-seller ancestry guard with per-route-merchant ancestry validation.
DROP TRIGGER IF EXISTS trg_commission_referral_settlement_seller_ancestry_snapshot_valid;

CREATE TRIGGER trg_commission_referral_settlement_seller_ancestry_snapshot_valid
BEFORE INSERT ON commission_referral_settlements
WHEN CASE WHEN json_valid(NEW.attribution_snapshot) THEN NOT (
  COALESCE(json_type(NEW.attribution_snapshot,'$.sellerMerchantId'),'missing') IN ('text','null')
  AND COALESCE(json_type(NEW.attribution_snapshot,'$.merchantAncestries'),'missing')='array'
  AND (
    NOT EXISTS (SELECT 1 FROM orders WHERE id=NEW.order_id)
    OR EXISTS (
      SELECT 1 FROM orders o
      WHERE o.id=NEW.order_id
        AND o.merchant_id IS json_extract(NEW.attribution_snapshot,'$.sellerMerchantId')
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.merchantAncestries') m
    WHERE m.type<>'object'
      OR json_type(m.value,'$.merchantId')<>'text'
      OR length(trim(json_extract(m.value,'$.merchantId')))=0
      OR COALESCE(json_type(m.value,'$.userIds'),'missing')<>'array'
      OR COALESCE(json_type(m.value,'$.edgeIds'),'missing')<>'array'
      OR COALESCE(json_type(m.value,'$.ruleVersions'),'missing')<>'array'
      OR json_array_length(m.value,'$.userIds')<>json_array_length(m.value,'$.edgeIds')
      OR json_array_length(m.value,'$.userIds')<>json_array_length(m.value,'$.ruleVersions')
      OR (SELECT COUNT(*) FROM json_each(m.value,'$.userIds'))<>(SELECT COUNT(DISTINCT value) FROM json_each(m.value,'$.userIds'))
      OR (SELECT COUNT(*) FROM json_each(m.value,'$.edgeIds'))<>(SELECT COUNT(DISTINCT value) FROM json_each(m.value,'$.edgeIds'))
      OR EXISTS (
        SELECT 1 FROM json_each(m.value,'$.userIds') u
        JOIN json_each(m.value,'$.edgeIds') e ON e.key=u.key
        JOIN json_each(m.value,'$.ruleVersions') v ON v.key=u.key
        LEFT JOIN referral_tree_edges edge ON edge.id=e.value
        WHERE edge.id IS NULL OR edge.status<>'verified'
          OR edge.parent_user_id IS NOT u.value OR edge.rule_version IS NOT v.value
          OR edge.child_user_id IS NOT CASE
            WHEN CAST(u.key AS INTEGER)+1<json_array_length(m.value,'$.userIds')
              THEN json_extract(m.value,'$.userIds['||(CAST(u.key AS INTEGER)+1)||']')
            ELSE json_extract(m.value,'$.merchantId') END
      )
      OR (json_array_length(m.value,'$.userIds')=0 AND EXISTS (
        SELECT 1 FROM referral_tree_edges edge WHERE edge.child_user_id=json_extract(m.value,'$.merchantId')
      ))
      OR (json_array_length(m.value,'$.userIds')>0 AND EXISTS (
        SELECT 1 FROM referral_tree_edges edge WHERE edge.child_user_id=json_extract(m.value,'$.userIds[0]')
      ))
  )
  AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.merchantAncestries'))
    =(SELECT COUNT(DISTINCT json_extract(value,'$.merchantId')) FROM json_each(NEW.attribution_snapshot,'$.merchantAncestries'))
  AND NOT EXISTS (
    SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.merchantAncestries') m
    WHERE NOT (
      (json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')>0 AND EXISTS (
        SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
        WHERE json_extract(p.value,'$.originalMerchantId')=json_extract(m.value,'$.merchantId')
           OR json_extract(p.value,'$.receivingMerchantId')=json_extract(m.value,'$.merchantId')
      ))
      OR (json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')=0
          AND json_extract(m.value,'$.merchantId')=json_extract(NEW.attribution_snapshot,'$.sellerMerchantId'))
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM (
      SELECT json_extract(p.value,'$.originalMerchantId') merchant_id
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
      UNION
      SELECT json_extract(p.value,'$.receivingMerchantId')
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
      UNION
      SELECT json_extract(NEW.attribution_snapshot,'$.sellerMerchantId')
      WHERE json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')=0
        AND json_type(NEW.attribution_snapshot,'$.sellerMerchantId')='text'
    ) expected
    WHERE NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.merchantAncestries') m
      WHERE json_extract(m.value,'$.merchantId')=expected.merchant_id
    )
  )
) ELSE 1 END
BEGIN
  SELECT RAISE(ABORT, 'referral settlement merchant ancestry snapshots must match verified route merchants and upstream chains');
END;
