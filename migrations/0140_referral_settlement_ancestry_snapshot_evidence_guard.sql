-- Validate the immutable attribution snapshot before a settlement header can be created.
-- The snapshot is a versioned, self-identifying JSON document, not an opaque text blob.
DROP TRIGGER IF EXISTS trg_commission_referral_settlement_attribution_snapshot_valid;

CREATE TRIGGER trg_commission_referral_settlement_attribution_snapshot_valid
BEFORE INSERT ON commission_referral_settlements
WHEN CASE
  WHEN json_valid(NEW.attribution_snapshot) THEN NOT (
    json_type(NEW.attribution_snapshot)='object'
    AND json_extract(NEW.attribution_snapshot,'$.schemaVersion')=2
    AND json_type(NEW.attribution_snapshot,'$.allocationId')='text'
    AND json_extract(NEW.attribution_snapshot,'$.allocationId')=NEW.allocation_id
    AND json_type(NEW.attribution_snapshot,'$.orderId')='text'
    AND json_extract(NEW.attribution_snapshot,'$.orderId')=NEW.order_id
    AND json_type(NEW.attribution_snapshot,'$.reserveId')='text'
    AND json_extract(NEW.attribution_snapshot,'$.reserveId')=NEW.reserve_id
    AND json_type(NEW.attribution_snapshot,'$.currency')='text'
    AND json_extract(NEW.attribution_snapshot,'$.currency')=NEW.currency
    AND json_type(NEW.attribution_snapshot,'$.ancestry.userIds')='array'
    AND json_type(NEW.attribution_snapshot,'$.ancestry.edgeIds')='array'
    AND json_type(NEW.attribution_snapshot,'$.ancestry.ruleVersions')='array'
    AND json_array_length(NEW.attribution_snapshot,'$.ancestry.userIds')
      =json_array_length(NEW.attribution_snapshot,'$.ancestry.edgeIds')
    AND json_array_length(NEW.attribution_snapshot,'$.ancestry.userIds')
      =json_array_length(NEW.attribution_snapshot,'$.ancestry.ruleVersions')
    AND json_type(NEW.attribution_snapshot,'$.transactionReferral.merchantIds')='array'
    AND json_type(NEW.attribution_snapshot,'$.transactionReferral.routeIds')='array'
    AND json_type(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')='array'
    AND (
      (json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeIds')=0
       AND json_array_length(NEW.attribution_snapshot,'$.transactionReferral.merchantIds')=0
       AND json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')=0)
      OR
      (json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeIds')>0
       AND json_array_length(NEW.attribution_snapshot,'$.transactionReferral.merchantIds')>0
       AND json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')>0)
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
      WHERE p.type<>'object'
        OR json_type(p.value,'$.evidenceId')<>'text'
        OR json_type(p.value,'$.routeId')<>'text'
        OR json_type(p.value,'$.orderId')<>'text'
        OR json_type(p.value,'$.allocationId')<>'text'
        OR json_type(p.value,'$.originalMerchantId')<>'text'
        OR json_type(p.value,'$.receivingMerchantId')<>'text'
        OR json_type(p.value,'$.attemptNo')<>'integer'
        OR length(trim(json_extract(p.value,'$.evidenceId'), char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR length(trim(json_extract(p.value,'$.routeId'), char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR length(trim(json_extract(p.value,'$.orderId'), char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR length(trim(json_extract(p.value,'$.allocationId'), char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR length(trim(json_extract(p.value,'$.originalMerchantId'), char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR length(trim(json_extract(p.value,'$.receivingMerchantId'), char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR json_extract(p.value,'$.evidenceId')<>trim(json_extract(p.value,'$.evidenceId'), char(9)||char(10)||char(11)||char(12)||char(13)||' ')
        OR json_extract(p.value,'$.routeId')<>trim(json_extract(p.value,'$.routeId'), char(9)||char(10)||char(11)||char(12)||char(13)||' ')
        OR json_extract(p.value,'$.orderId')<>trim(json_extract(p.value,'$.orderId'), char(9)||char(10)||char(11)||char(12)||char(13)||' ')
        OR json_extract(p.value,'$.allocationId')<>trim(json_extract(p.value,'$.allocationId'), char(9)||char(10)||char(11)||char(12)||char(13)||' ')
        OR json_extract(p.value,'$.originalMerchantId')<>trim(json_extract(p.value,'$.originalMerchantId'), char(9)||char(10)||char(11)||char(12)||char(13)||' ')
        OR json_extract(p.value,'$.receivingMerchantId')<>trim(json_extract(p.value,'$.receivingMerchantId'), char(9)||char(10)||char(11)||char(12)||char(13)||' ')
        OR json_extract(p.value,'$.originalMerchantId')=json_extract(p.value,'$.receivingMerchantId')
        OR json_extract(p.value,'$.attemptNo') NOT BETWEEN 1 AND 3
    )
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants'))
      =(SELECT COUNT(DISTINCT json_extract(value,'$.evidenceId')) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants'))
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
      WHERE NOT EXISTS (
        SELECT 1
        FROM stockout_route_fulfilled_evidence e
        JOIN stockout_route_order_intents i ON i.id=e.route_intent_id
        JOIN stockout_referral_routes r ON r.id=e.route_id
        JOIN orders o ON o.id=e.order_id
        WHERE e.id=json_extract(p.value,'$.evidenceId')
          AND e.route_id=json_extract(p.value,'$.routeId')
          AND e.order_id=json_extract(p.value,'$.orderId')
          AND e.allocation_id=json_extract(p.value,'$.allocationId')
          AND r.original_merchant_id=json_extract(p.value,'$.originalMerchantId')
          AND e.receiving_merchant_id=json_extract(p.value,'$.receivingMerchantId')
          AND r.attempt_no=json_extract(p.value,'$.attemptNo')
          AND i.route_id=r.id AND i.order_id=o.id
          AND i.original_merchant_id=r.original_merchant_id
          AND i.receiving_merchant_id=e.receiving_merchant_id
          AND o.status='fulfilled'
      )
    )
    AND (
      (
        json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')=0
        AND NOT EXISTS (
          SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=NEW.order_id
        )
      )
      OR
      (
        json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')>0
        AND EXISTS (
          SELECT 1
          FROM stockout_route_order_intents current_i
          JOIN stockout_referral_routes current_r ON current_r.id=current_i.route_id
          WHERE current_i.order_id=NEW.order_id
            AND EXISTS (
              SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
              WHERE json_extract(p.value,'$.orderId')=NEW.order_id
                AND json_extract(p.value,'$.allocationId')=NEW.allocation_id
            )
            AND NOT EXISTS (
              SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
              WHERE NOT EXISTS (
                SELECT 1
                FROM stockout_route_order_intents participant_i
                JOIN stockout_referral_routes participant_r ON participant_r.id=participant_i.route_id
                WHERE participant_i.order_id=json_extract(p.value,'$.orderId')
                  AND participant_r.id=json_extract(p.value,'$.routeId')
                  AND participant_r.original_product_id=current_r.original_product_id
                  AND participant_r.original_merchant_id=current_r.original_merchant_id
                  AND participant_r.canonical_product_id=current_r.canonical_product_id
                  AND participant_r.manufacturing_year=current_r.manufacturing_year
                  AND participant_r.attempt_no<=current_r.attempt_no
              )
            )
        )
      )
    )
    AND (
      (
        json_array_length(NEW.attribution_snapshot,'$.ancestry.userIds')=0
        AND NOT EXISTS (
          SELECT 1
          FROM orders o
          JOIN referral_tree_edges edge ON edge.child_user_id=o.customer_user_id
          WHERE o.id=NEW.order_id
        )
      )
      OR
      (
        json_array_length(NEW.attribution_snapshot,'$.ancestry.userIds')>0
        AND EXISTS (
          SELECT 1 FROM orders o
          WHERE o.id=NEW.order_id AND o.customer_user_id IS NOT NULL
        )
        AND NOT EXISTS (
          SELECT 1
          FROM json_each(NEW.attribution_snapshot,'$.ancestry.userIds') u
          JOIN json_each(NEW.attribution_snapshot,'$.ancestry.edgeIds') e ON e.key=u.key
          JOIN json_each(NEW.attribution_snapshot,'$.ancestry.ruleVersions') v ON v.key=u.key
          LEFT JOIN referral_tree_edges edge ON edge.id=e.value
          JOIN orders o ON o.id=NEW.order_id
          WHERE edge.id IS NULL
            OR edge.parent_user_id IS NOT u.value
            OR edge.status<>'verified'
            OR edge.rule_version IS NOT v.value
            OR edge.child_user_id IS NOT CASE
              WHEN CAST(u.key AS INTEGER)+1 < json_array_length(NEW.attribution_snapshot,'$.ancestry.userIds')
                THEN json_extract(NEW.attribution_snapshot,'$.ancestry.userIds','$[' || (CAST(u.key AS INTEGER)+1) || ']')
              ELSE o.customer_user_id
            END
        )
        AND NOT EXISTS (
          SELECT 1 FROM referral_tree_edges extra
          WHERE extra.child_user_id=json_extract(NEW.attribution_snapshot,'$.ancestry.userIds','$[0]')
        )
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeIds') x
      WHERE NOT EXISTS (
        SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
        WHERE json_extract(p.value,'$.routeId')=x.value
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.merchantIds') x
      WHERE NOT EXISTS (
        SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
        WHERE json_extract(p.value,'$.receivingMerchantId')=x.value
      )
    )
    AND (SELECT COUNT(DISTINCT json_extract(value,'$.routeId')) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants'))
      =json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeIds')
    AND (SELECT COUNT(DISTINCT json_extract(value,'$.receivingMerchantId')) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants'))
      =json_array_length(NEW.attribution_snapshot,'$.transactionReferral.merchantIds')
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.ancestry.userIds') j
      WHERE j.type<>'text' OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0 OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.ancestry.edgeIds') j
      WHERE j.type<>'text' OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0 OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.ancestry.ruleVersions') j
      WHERE j.type<>'text' OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0 OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.merchantIds') j
      WHERE j.type<>'text' OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0 OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeIds') j
      WHERE j.type<>'text' OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0 OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.ancestry.userIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.ancestry.userIds'))
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.ancestry.edgeIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.ancestry.edgeIds'))
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.merchantIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.merchantIds'))
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeIds'))
  )
  ELSE 1
END
BEGIN
  SELECT RAISE(ABORT, 'referral settlement attribution snapshot must be valid versioned JSON matching its source');
END;
