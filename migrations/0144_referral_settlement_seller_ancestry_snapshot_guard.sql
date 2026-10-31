-- The seller's registration-code ancestry is independent from the ordering customer's ancestry.
-- This additive guard binds the immutable seller ancestry snapshot to orders.merchant_id.
CREATE TRIGGER trg_commission_referral_settlement_seller_ancestry_snapshot_valid
BEFORE INSERT ON commission_referral_settlements
WHEN CASE
  WHEN json_valid(NEW.attribution_snapshot) THEN NOT (
    json_type(NEW.attribution_snapshot,'$.merchantAncestry.userIds')='array'
    AND json_type(NEW.attribution_snapshot,'$.merchantAncestry.edgeIds')='array'
    AND json_type(NEW.attribution_snapshot,'$.merchantAncestry.ruleVersions')='array'
    AND json_array_length(NEW.attribution_snapshot,'$.merchantAncestry.userIds')
      =json_array_length(NEW.attribution_snapshot,'$.merchantAncestry.edgeIds')
    AND json_array_length(NEW.attribution_snapshot,'$.merchantAncestry.userIds')
      =json_array_length(NEW.attribution_snapshot,'$.merchantAncestry.ruleVersions')
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.merchantAncestry.userIds') j
      WHERE j.type<>'text'
        OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.merchantAncestry.edgeIds') j
      WHERE j.type<>'text'
        OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.merchantAncestry.ruleVersions') j
      WHERE j.type<>'text'
        OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.merchantAncestry.userIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.merchantAncestry.userIds'))
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.merchantAncestry.edgeIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.merchantAncestry.edgeIds'))
    AND (
      (
        json_array_length(NEW.attribution_snapshot,'$.merchantAncestry.userIds')=0
        AND NOT EXISTS (
          SELECT 1
          FROM orders o
          JOIN referral_tree_edges edge ON edge.child_user_id=o.merchant_id
          WHERE o.id=NEW.order_id
        )
      )
      OR
      (
        json_array_length(NEW.attribution_snapshot,'$.merchantAncestry.userIds')>0
        AND EXISTS (
          SELECT 1 FROM orders o
          WHERE o.id=NEW.order_id AND o.merchant_id IS NOT NULL
        )
        AND NOT EXISTS (
          SELECT 1
          FROM json_each(NEW.attribution_snapshot,'$.merchantAncestry.userIds') u
          JOIN json_each(NEW.attribution_snapshot,'$.merchantAncestry.edgeIds') e ON e.key=u.key
          JOIN json_each(NEW.attribution_snapshot,'$.merchantAncestry.ruleVersions') v ON v.key=u.key
          LEFT JOIN referral_tree_edges edge ON edge.id=e.value
          JOIN orders o ON o.id=NEW.order_id
          WHERE edge.id IS NULL
            OR edge.parent_user_id IS NOT u.value
            OR edge.status<>'verified'
            OR edge.rule_version IS NOT v.value
            OR edge.child_user_id IS NOT CASE
              WHEN CAST(u.key AS INTEGER)+1 < json_array_length(NEW.attribution_snapshot,'$.merchantAncestry.userIds')
                THEN json_extract(NEW.attribution_snapshot,'$.merchantAncestry.userIds[' || (CAST(u.key AS INTEGER)+1) || ']')
              ELSE o.merchant_id
            END
        )
        AND NOT EXISTS (
          SELECT 1 FROM referral_tree_edges extra
          WHERE extra.child_user_id=json_extract(NEW.attribution_snapshot,'$.merchantAncestry.userIds[0]')
        )
      )
    )
  )
  ELSE 1
END
BEGIN
  SELECT RAISE(ABORT, 'referral settlement attribution snapshot must be valid versioned JSON with seller ancestry matching the fulfilled order merchant');
END;
