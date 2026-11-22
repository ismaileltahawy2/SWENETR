-- Extend the immutable settlement snapshot guard to accept both legacy-v1 route evidence
-- and v2 order-specific sequential-chain evidence. No legacy evidence is backfilled.
-- V2 route participant IDs are the resolver's deterministic fulfillmentEvidenceId:hopId pair.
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
      WHERE NOT (
        EXISTS (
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
        OR
        EXISTS (
          SELECT 1
          FROM stockout_route_order_fulfillment_evidence e
          JOIN stockout_route_order_snapshots s
            ON s.id=e.snapshot_id AND s.order_id=e.order_id
          JOIN stockout_route_order_snapshot_hops sh
            ON sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id
          JOIN stockout_route_hops h
            ON h.id=sh.hop_id AND h.chain_id=sh.chain_id AND h.sequence_no=sh.sequence_no
          JOIN stockout_route_chains ch
            ON ch.id=s.chain_id
           AND ch.root_product_id=s.root_product_id
           AND ch.root_merchant_id=s.root_merchant_id
           AND ch.canonical_product_id=s.canonical_product_id
           AND ch.manufacturing_year=s.manufacturing_year
          JOIN orders o ON o.id=e.order_id
          JOIN commission_allocations a ON a.id=e.allocation_id
          WHERE e.id || ':' || h.id=json_extract(p.value,'$.evidenceId')
            AND h.id=json_extract(p.value,'$.routeId')
            AND e.order_id=json_extract(p.value,'$.orderId')
            AND e.allocation_id=json_extract(p.value,'$.allocationId')
            AND h.source_merchant_id=json_extract(p.value,'$.originalMerchantId')
            AND h.receiving_merchant_id=json_extract(p.value,'$.receivingMerchantId')
            AND h.sequence_no=json_extract(p.value,'$.attemptNo')
            AND o.status='fulfilled'
            AND a.order_id=o.id
            AND a.rule_version='commission-split-v2-50-20-20-10'
            AND s.hop_count BETWEEN 1 AND 3
            AND e.chain_id=s.chain_id
            AND e.terminal_hop_id=s.terminal_hop_id
            AND e.hop_count=s.hop_count
            AND EXISTS (
              SELECT 1 FROM stockout_route_hops terminal
              WHERE terminal.id=s.terminal_hop_id
                AND terminal.chain_id=s.chain_id
                AND terminal.sequence_no=s.hop_count
                AND o.product_id=terminal.receiving_product_id
                AND o.merchant_id=terminal.receiving_merchant_id
            )
            AND o.product_id=(SELECT terminal.receiving_product_id FROM stockout_route_hops terminal WHERE terminal.id=s.terminal_hop_id AND terminal.chain_id=s.chain_id)
            AND o.merchant_id=(SELECT terminal.receiving_merchant_id FROM stockout_route_hops terminal WHERE terminal.id=s.terminal_hop_id AND terminal.chain_id=s.chain_id)
        )
      )
    )
    AND (
      (
        json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')=0
        AND NOT EXISTS (
          SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=NEW.order_id
        )
        AND NOT EXISTS (
          SELECT 1 FROM stockout_route_order_snapshots s WHERE s.order_id=NEW.order_id
        )
      )
      OR
      (
        json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')>0
        AND (
          EXISTS (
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
          OR
          EXISTS (
            SELECT 1
            FROM stockout_route_order_fulfillment_evidence e
            JOIN stockout_route_order_snapshots s
              ON s.id=e.snapshot_id AND s.order_id=e.order_id
            JOIN stockout_route_chains ch
              ON ch.id=s.chain_id
             AND ch.root_product_id=s.root_product_id
             AND ch.root_merchant_id=s.root_merchant_id
             AND ch.canonical_product_id=s.canonical_product_id
             AND ch.manufacturing_year=s.manufacturing_year
            JOIN orders o ON o.id=e.order_id
            JOIN commission_allocations a ON a.id=e.allocation_id
            WHERE e.order_id=NEW.order_id
              AND e.allocation_id=NEW.allocation_id
              AND s.order_id=NEW.order_id
              AND o.status='fulfilled'
              AND a.order_id=o.id
              AND a.rule_version='commission-split-v2-50-20-20-10'
              AND s.hop_count BETWEEN 1 AND 3
              AND e.chain_id=s.chain_id
              AND e.terminal_hop_id=s.terminal_hop_id
              AND e.hop_count=s.hop_count
            AND EXISTS (
              SELECT 1 FROM stockout_route_hops terminal
              WHERE terminal.id=s.terminal_hop_id
                AND terminal.chain_id=s.chain_id
                AND terminal.sequence_no=s.hop_count
                AND o.product_id=terminal.receiving_product_id
                AND o.merchant_id=terminal.receiving_merchant_id
            )
              AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh
                   WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
                     AND sh.chain_id=s.chain_id)=s.hop_count
              AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants'))=s.hop_count
              AND NOT EXISTS (
                SELECT 1
                FROM stockout_route_order_snapshot_hops sh
                JOIN stockout_route_hops h
                  ON h.id=sh.hop_id AND h.chain_id=sh.chain_id
                 AND h.sequence_no=sh.sequence_no
                WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
                  AND sh.chain_id=s.chain_id
                  AND NOT EXISTS (
                    SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
                    WHERE json_extract(p.value,'$.evidenceId')=e.id || ':' || h.id
                      AND json_extract(p.value,'$.routeId')=h.id
                      AND json_extract(p.value,'$.orderId')=e.order_id
                      AND json_extract(p.value,'$.allocationId')=e.allocation_id
                      AND json_extract(p.value,'$.originalMerchantId')=h.source_merchant_id
                      AND json_extract(p.value,'$.receivingMerchantId')=h.receiving_merchant_id
                      AND json_extract(p.value,'$.attemptNo')=h.sequence_no
                      AND CAST(p.key AS INTEGER)=sh.sequence_no-1
                      AND json_extract(
                        NEW.attribution_snapshot,
                        '$.transactionReferral.routeIds[' || (sh.sequence_no-1) || ']'
                      )=h.id
                  )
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
                THEN json_extract(NEW.attribution_snapshot,'$.ancestry.userIds[' || (CAST(u.key AS INTEGER)+1) || ']')
              ELSE o.customer_user_id
            END
        )
        AND NOT EXISTS (
          SELECT 1 FROM referral_tree_edges extra
          WHERE extra.child_user_id=json_extract(NEW.attribution_snapshot,'$.ancestry.userIds[0]')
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
