-- Add the explicit v2 order-snapshot / route-chain / hop identity guard
-- after the writer branch's 0150 target-role migration and 0151 commission-rate
-- migration. This preserves both established migration contracts.
--
-- Legacy routeId/attemptNo remain compatibility projections. They are not
-- sufficient identity: each v2 participant must also name the exact immutable
-- order snapshot, chain, hop, and contiguous sequence persisted in D1.
CREATE TRIGGER trg_commission_referral_settlement_explicit_route_hop_identity_guard
BEFORE INSERT ON commission_referral_settlements
WHEN json_valid(NEW.attribution_snapshot)
  AND json_extract(NEW.attribution_snapshot,'$.schemaVersion')=2
  AND json_array_length(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants')>0
  AND (
    EXISTS (
      SELECT 1
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
      WHERE p.type<>'object'
        OR json_type(p.value,'$.orderSnapshotId')<>'text'
        OR json_type(p.value,'$.chainId')<>'text'
        OR json_type(p.value,'$.hopId')<>'text'
        OR json_type(p.value,'$.sequenceNo')<>'integer'
        OR length(trim(json_extract(p.value,'$.orderSnapshotId')))=0
        OR length(trim(json_extract(p.value,'$.chainId')))=0
        OR length(trim(json_extract(p.value,'$.hopId')))=0
        OR json_extract(p.value,'$.hopId')<>json_extract(p.value,'$.routeId')
        OR json_extract(p.value,'$.sequenceNo')<>json_extract(p.value,'$.attemptNo')
        OR json_extract(p.value,'$.sequenceNo')<>CAST(p.key AS INTEGER)+1
        OR json_extract(p.value,'$.orderId')<>NEW.order_id
        OR json_extract(p.value,'$.allocationId')<>NEW.allocation_id
    )
    OR EXISTS (
      SELECT 1
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
      WHERE NOT EXISTS (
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
          AND e.order_id=json_extract(p.value,'$.orderId')
          AND e.allocation_id=json_extract(p.value,'$.allocationId')
          AND s.id=json_extract(p.value,'$.orderSnapshotId')
          AND s.chain_id=json_extract(p.value,'$.chainId')
          AND h.id=json_extract(p.value,'$.hopId')
          AND h.id=json_extract(p.value,'$.routeId')
          AND h.sequence_no=json_extract(p.value,'$.sequenceNo')
          AND h.sequence_no=json_extract(p.value,'$.attemptNo')
          AND h.source_merchant_id=json_extract(p.value,'$.originalMerchantId')
          AND h.receiving_merchant_id=json_extract(p.value,'$.receivingMerchantId')
          AND CAST(p.key AS INTEGER)=sh.sequence_no-1
          AND o.status='fulfilled'
          AND a.order_id=o.id
          AND a.rule_version='commission-split-v2-50-20-20-10'
      )
    )
    OR (SELECT COUNT(DISTINCT json_extract(value,'$.orderSnapshotId'))
        FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants'))<>1
    OR (SELECT COUNT(DISTINCT json_extract(value,'$.chainId'))
        FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants'))<>1
  )
BEGIN
  SELECT RAISE(ABORT, 'referral settlement route participants require exact explicit chain, order snapshot, hop, and sequence identities');
END;
