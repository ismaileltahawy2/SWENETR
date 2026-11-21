-- Replace the legacy route parent while preserving every directly dependent evidence row.
-- New route attempts are unique/sequential within the source merchant's durable restock epoch.
-- Historical NULL epochs remain unknown and block renewal for the same original product.
CREATE TABLE _stockout_route_order_intents_backup AS
  SELECT * FROM stockout_route_order_intents;
CREATE TABLE _stockout_route_fulfilled_evidence_backup AS
  SELECT * FROM stockout_route_fulfilled_evidence;
CREATE TABLE _stockout_route_legacy_hop_links_backup AS
  SELECT * FROM stockout_route_legacy_hop_links;
CREATE TABLE _stockout_horizontal_entitlements_backup AS
  SELECT * FROM stockout_horizontal_entitlements;

DROP TABLE stockout_horizontal_entitlements;
DROP TABLE stockout_route_fulfilled_evidence;
DROP TABLE stockout_route_order_intents;
DROP TABLE stockout_route_legacy_hop_links;

CREATE TABLE stockout_referral_routes_epoch_rebuild (
  id TEXT PRIMARY KEY,
  original_product_id TEXT NOT NULL REFERENCES products(id),
  original_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL CHECK (length(trim(manufacturing_year)) BETWEEN 4 AND 10),
  confirmed_fulfilled_sales INTEGER NOT NULL CHECK (confirmed_fulfilled_sales >= 3),
  identity_verified INTEGER NOT NULL CHECK (identity_verified = 1),
  original_stock_at_route INTEGER NOT NULL CHECK (original_stock_at_route = 0),
  attempt_no INTEGER NOT NULL CHECK (attempt_no BETWEEN 1 AND 3),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  route_status TEXT NOT NULL DEFAULT 'created' CHECK (route_status IN ('created','restock_notified','listing_hidden')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  source_restock_epoch INTEGER CHECK (source_restock_epoch IS NULL OR source_restock_epoch >= 0),
  receiving_restock_epoch INTEGER CHECK (receiving_restock_epoch IS NULL OR receiving_restock_epoch >= 0),
  CHECK (original_product_id <> receiving_product_id),
  CHECK (original_merchant_id <> receiving_merchant_id)
);

INSERT INTO stockout_referral_routes_epoch_rebuild
  (id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,
   canonical_product_id,manufacturing_year,confirmed_fulfilled_sales,identity_verified,
   original_stock_at_route,attempt_no,idempotency_key,route_status,created_at,
   source_restock_epoch,receiving_restock_epoch)
SELECT id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,
       canonical_product_id,manufacturing_year,confirmed_fulfilled_sales,identity_verified,
       original_stock_at_route,attempt_no,idempotency_key,route_status,created_at,
       source_restock_epoch,NULL
FROM stockout_referral_routes;

DROP TABLE stockout_referral_routes;
ALTER TABLE stockout_referral_routes_epoch_rebuild RENAME TO stockout_referral_routes;

CREATE INDEX idx_stockout_routes_origin_created
  ON stockout_referral_routes(original_product_id,created_at);
CREATE UNIQUE INDEX idx_stockout_routes_product_epoch_attempt
  ON stockout_referral_routes(original_product_id,source_restock_epoch,attempt_no)
  WHERE source_restock_epoch IS NOT NULL;
CREATE UNIQUE INDEX idx_stockout_routes_legacy_product_attempt
  ON stockout_referral_routes(original_product_id,attempt_no)
  WHERE source_restock_epoch IS NULL;
CREATE INDEX idx_stockout_routes_receiver_epoch
  ON stockout_referral_routes(receiving_merchant_id,canonical_product_id,receiving_restock_epoch);

-- Recreate the direct dependent tables. Rows are restored before their insert guards
-- are reinstalled so historical evidence is preserved verbatim, not re-evaluated.
CREATE TABLE stockout_route_order_intents (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES stockout_referral_routes(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  original_product_id TEXT NOT NULL REFERENCES products(id),
  original_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (original_product_id <> receiving_product_id),
  CHECK (original_merchant_id <> receiving_merchant_id)
);
CREATE INDEX idx_stockout_route_intents_route
  ON stockout_route_order_intents(route_id,created_at);

CREATE TABLE stockout_route_fulfilled_evidence (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES stockout_referral_routes(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id),
  route_intent_id TEXT NOT NULL UNIQUE REFERENCES stockout_route_order_intents(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  evidence_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_stockout_route_fulfilled_evidence_route
  ON stockout_route_fulfilled_evidence(route_id,evidence_at);

CREATE TABLE stockout_route_legacy_hop_links (
  route_id TEXT PRIMARY KEY REFERENCES stockout_referral_routes(id),
  chain_id TEXT NOT NULL,
  hop_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (chain_id,hop_id)
    REFERENCES stockout_route_hops(chain_id,id)
);

CREATE TABLE stockout_horizontal_entitlements (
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
CREATE INDEX idx_stockout_horizontal_entitlement_cap
  ON stockout_horizontal_entitlements(beneficiary_merchant_id,canonical_product_id,restock_epoch);

INSERT INTO stockout_route_order_intents SELECT * FROM _stockout_route_order_intents_backup;
INSERT INTO stockout_route_fulfilled_evidence SELECT * FROM _stockout_route_fulfilled_evidence_backup;
INSERT INTO stockout_route_legacy_hop_links SELECT * FROM _stockout_route_legacy_hop_links_backup;
INSERT INTO stockout_horizontal_entitlements SELECT * FROM _stockout_horizontal_entitlements_backup;

DROP TABLE _stockout_horizontal_entitlements_backup;
DROP TABLE _stockout_route_fulfilled_evidence_backup;
DROP TABLE _stockout_route_order_intents_backup;
DROP TABLE _stockout_route_legacy_hop_links_backup;

-- Route creation guards, updated so attempts and receiving participation are epoch-scoped.
CREATE TRIGGER trg_stockout_route_canonical_identity_verified
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1 FROM canonical_product_identities identity
  WHERE identity.id=NEW.canonical_product_id
    AND identity.verification_status='verified'
    AND identity.canonical_key IS NOT NULL
    AND length(trim(identity.canonical_key))>0
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires a verified canonical product identity');
END;

CREATE TRIGGER trg_stockout_route_verified_year_guard
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN canonical_product_identities identity ON identity.id=origin.canonical_product_id
  WHERE origin.id=NEW.original_product_id
    AND origin.canonical_product_id=NEW.canonical_product_id
    AND identity.verification_status='verified'
    AND json_valid(identity.canonical_key)
    AND lower(trim(NEW.manufacturing_year))=lower(trim(json_extract(identity.canonical_key,'$[2]')))
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires matching verified manufacturing year');
END;

CREATE TRIGGER trg_stockout_route_insert_verified_state
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN products receiver ON receiver.id=NEW.receiving_product_id
  WHERE origin.id=NEW.original_product_id
    AND origin.owner_id=NEW.original_merchant_id
    AND origin.stock=0
    AND origin.status='active'
    AND origin.deleted_at IS NULL
    AND origin.canonical_product_id=NEW.canonical_product_id
    AND receiver.owner_id=NEW.receiving_merchant_id
    AND receiver.stock>0
    AND receiver.status='active'
    AND receiver.deleted_at IS NULL
    AND receiver.canonical_product_id=NEW.canonical_product_id
    AND (
      SELECT COUNT(*) FROM orders completed
      WHERE completed.merchant_id=NEW.original_merchant_id
        AND completed.status='fulfilled'
        AND completed.canonical_product_id=NEW.canonical_product_id
    )>=3
    AND NEW.confirmed_fulfilled_sales<=(
      SELECT COUNT(*) FROM orders completed
      WHERE completed.merchant_id=NEW.original_merchant_id
        AND completed.status='fulfilled'
        AND completed.canonical_product_id=NEW.canonical_product_id
    )
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires three real fulfilled sales of the exact canonical product');
END;

CREATE TRIGGER trg_stockout_route_receiver_must_be_merchant
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM users receiver_owner
  JOIN products receiver ON receiver.owner_id=receiver_owner.id
  WHERE receiver.id=NEW.receiving_product_id
    AND receiver_owner.id=NEW.receiving_merchant_id
    AND receiver_owner.role='merchant'
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route receiver must be owned by a merchant account');
END;

CREATE TRIGGER trg_stockout_route_restock_epochs_valid
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.source_restock_epoch IS NULL
  OR NEW.receiving_restock_epoch IS NULL
  OR NEW.source_restock_epoch<>COALESCE((
    SELECT MAX(e.restock_epoch) FROM product_inventory_restock_events e
    WHERE e.merchant_id=NEW.original_merchant_id
      AND e.canonical_product_id IS NEW.canonical_product_id
  ),0)
  OR NEW.receiving_restock_epoch<>COALESCE((
    SELECT MAX(e.restock_epoch) FROM product_inventory_restock_events e
    WHERE e.merchant_id=NEW.receiving_merchant_id
      AND e.canonical_product_id IS NEW.canonical_product_id
  ),0)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires current durable source and receiving merchant restock epochs');
END;

CREATE TRIGGER trg_stockout_route_sequential_attempt
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.source_restock_epoch IS NULL
  OR NEW.receiving_restock_epoch IS NULL
  OR EXISTS (
    SELECT 1 FROM stockout_referral_routes legacy
    WHERE legacy.original_product_id=NEW.original_product_id
      AND legacy.source_restock_epoch IS NULL
  )
  OR NEW.attempt_no<>(
    SELECT COUNT(*)+1 FROM stockout_referral_routes existing
    WHERE existing.original_product_id=NEW.original_product_id
      AND existing.source_restock_epoch=NEW.source_restock_epoch
  )
  OR EXISTS (
    SELECT 1 FROM stockout_referral_routes existing
    WHERE existing.canonical_product_id=NEW.canonical_product_id
      AND existing.receiving_merchant_id=NEW.receiving_merchant_id
      AND (existing.receiving_restock_epoch IS NULL
        OR existing.receiving_restock_epoch=NEW.receiving_restock_epoch)
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout route attempt must be sequential within its restock epoch and use a new receiving merchant');
END;

CREATE TRIGGER trg_stockout_route_next_attempt_requires_notification
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.attempt_no>1
  AND NOT EXISTS (
    SELECT 1 FROM stockout_referral_routes previous_route
    WHERE previous_route.original_product_id=NEW.original_product_id
      AND previous_route.source_restock_epoch=NEW.source_restock_epoch
      AND previous_route.attempt_no=NEW.attempt_no-1
      AND previous_route.route_status='restock_notified'
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout reroute requires notification of the previous attempt in the same restock epoch');
END;

CREATE TRIGGER trg_stockout_route_immutable
BEFORE UPDATE ON stockout_referral_routes
WHEN NEW.id IS NOT OLD.id
  OR NEW.original_product_id IS NOT OLD.original_product_id
  OR NEW.original_merchant_id IS NOT OLD.original_merchant_id
  OR NEW.receiving_product_id IS NOT OLD.receiving_product_id
  OR NEW.receiving_merchant_id IS NOT OLD.receiving_merchant_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.manufacturing_year IS NOT OLD.manufacturing_year
  OR NEW.confirmed_fulfilled_sales IS NOT OLD.confirmed_fulfilled_sales
  OR NEW.identity_verified IS NOT OLD.identity_verified
  OR NEW.original_stock_at_route IS NOT OLD.original_stock_at_route
  OR NEW.attempt_no IS NOT OLD.attempt_no
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.source_restock_epoch IS NOT OLD.source_restock_epoch
  OR NEW.receiving_restock_epoch IS NOT OLD.receiving_restock_epoch
  OR NOT (
    (OLD.route_status='created' AND NEW.route_status IN ('created','restock_notified','listing_hidden'))
    OR (OLD.route_status='restock_notified' AND NEW.route_status IN ('restock_notified','listing_hidden'))
    OR (OLD.route_status='listing_hidden' AND NEW.route_status='listing_hidden')
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout route identity and restock epochs are immutable or status transition is invalid');
END;

CREATE TRIGGER trg_stockout_route_no_delete
BEFORE DELETE ON stockout_referral_routes
BEGIN
  SELECT RAISE(ABORT, 'stockout route records are append-only');
END;

CREATE TRIGGER trg_stockout_route_status_requires_both_notifications
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='restock_notified'
  AND OLD.route_status='created'
  AND (
    (SELECT COUNT(*) FROM user_notifications n
     WHERE n.route_id=NEW.id
       AND n.kind='stockout_referral'
       AND n.user_id IN (NEW.original_merchant_id,NEW.receiving_merchant_id))<>2
    OR NEW.original_merchant_id=NEW.receiving_merchant_id
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout route cannot be marked notified until both merchants have durable notifications');
END;

CREATE TRIGGER trg_stockout_route_hide_requires_final_notified_attempt
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='listing_hidden'
  AND NOT (
    OLD.route_status='restock_notified'
    AND (
      EXISTS (
        SELECT 1
        FROM stockout_route_legacy_hop_links l
        JOIN stockout_route_hops h ON h.id=l.hop_id AND h.chain_id=l.chain_id
        WHERE l.route_id=NEW.id AND h.sequence_no=3
      )
      OR (
        NEW.attempt_no=3
        AND NOT EXISTS (
          SELECT 1 FROM stockout_route_legacy_hop_links l WHERE l.route_id=NEW.id
        )
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout listing can be hidden only after notification on the third sequential chain hop');
END;

CREATE TRIGGER trg_stockout_final_route_hides_origin_product
AFTER UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='listing_hidden'
  AND OLD.route_status<>'listing_hidden'
  AND (
    EXISTS (
      SELECT 1
      FROM stockout_route_legacy_hop_links l
      JOIN stockout_route_hops h ON h.id=l.hop_id AND h.chain_id=l.chain_id
      WHERE l.route_id=NEW.id AND h.sequence_no=3
    )
    OR (
      NEW.attempt_no=3
      AND NOT EXISTS (
        SELECT 1 FROM stockout_route_legacy_hop_links l WHERE l.route_id=NEW.id
      )
    )
  )
BEGIN
  UPDATE products
  SET status='paused',
      deleted_at=COALESCE(deleted_at,datetime('now'))
  WHERE id=COALESCE(
      (SELECT ch.root_product_id
       FROM stockout_route_legacy_hop_links l
       JOIN stockout_route_chains ch ON ch.id=l.chain_id
       WHERE l.route_id=NEW.id),
      NEW.original_product_id
    )
    AND owner_id=COALESCE(
      (SELECT ch.root_merchant_id
       FROM stockout_route_legacy_hop_links l
       JOIN stockout_route_chains ch ON ch.id=l.chain_id
       WHERE l.route_id=NEW.id),
      NEW.original_merchant_id
    )
    AND stock=0
    AND status='active'
    AND deleted_at IS NULL;
END;

CREATE TRIGGER trg_stockout_route_confirmed_duplicate_hold
BEFORE INSERT ON stockout_referral_routes
WHEN EXISTS (
  SELECT 1 FROM canonical_product_identity_listing_admission a
  WHERE a.canonical_product_id=NEW.canonical_product_id
    AND a.new_listing_allowed=0
)
BEGIN
  SELECT RAISE(ABORT, 'new stockout route blocked: canonical identity has confirmed duplicate hold');
END;

CREATE TRIGGER trg_stockout_referral_routes_no_replace
BEFORE INSERT ON stockout_referral_routes
WHEN EXISTS (
  SELECT 1 FROM stockout_referral_routes existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (existing.original_product_id=NEW.original_product_id
         AND existing.attempt_no=NEW.attempt_no
         AND existing.source_restock_epoch IS NEW.source_restock_epoch)
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route identities cannot be replaced');
END;

-- Restore route-child evidence guards after the historical rows have been restored.
CREATE TRIGGER trg_stockout_route_intent_verified_insert
BEFORE INSERT ON stockout_route_order_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN orders o ON o.id=NEW.order_id
  JOIN products p ON p.id=o.product_id
  JOIN canonical_product_identities c ON c.id=NEW.canonical_product_id
  WHERE r.id=NEW.route_id
    AND r.route_status IN ('restock_notified','listing_hidden')
    AND r.original_product_id=NEW.original_product_id
    AND r.original_merchant_id=NEW.original_merchant_id
    AND r.receiving_product_id=NEW.receiving_product_id
    AND r.receiving_merchant_id=NEW.receiving_merchant_id
    AND r.canonical_product_id=NEW.canonical_product_id
    AND r.manufacturing_year=NEW.manufacturing_year
    AND o.status='pending'
    AND o.idempotency_key=NEW.idempotency_key
    AND o.product_id=NEW.receiving_product_id
    AND o.merchant_id=NEW.receiving_merchant_id
    AND o.canonical_product_id=NEW.canonical_product_id
    AND p.owner_id=NEW.receiving_merchant_id
    AND p.canonical_product_id=NEW.canonical_product_id
    AND p.status='active'
    AND p.deleted_at IS NULL
    AND c.verification_status='verified'
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route intent requires a matching pending order and verified route');
END;

CREATE TRIGGER trg_stockout_route_intent_immutable
BEFORE UPDATE ON stockout_route_order_intents
WHEN NEW.id IS NOT OLD.id
  OR NEW.route_id IS NOT OLD.route_id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.original_product_id IS NOT OLD.original_product_id
  OR NEW.original_merchant_id IS NOT OLD.original_merchant_id
  OR NEW.receiving_product_id IS NOT OLD.receiving_product_id
  OR NEW.receiving_merchant_id IS NOT OLD.receiving_merchant_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.manufacturing_year IS NOT OLD.manufacturing_year
  OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'stockout route order intent is immutable');
END;

CREATE TRIGGER trg_stockout_route_intent_no_delete
BEFORE DELETE ON stockout_route_order_intents
BEGIN
  SELECT RAISE(ABORT, 'stockout route order intents are append-only');
END;

CREATE TRIGGER trg_stockout_route_order_intents_no_replace
BEFORE INSERT ON stockout_route_order_intents
WHEN EXISTS (
  SELECT 1 FROM stockout_route_order_intents existing
  WHERE existing.id=NEW.id
     OR existing.order_id=NEW.order_id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route order intent identities cannot be replaced');
END;

CREATE TRIGGER trg_stockout_route_fulfilled_evidence_valid_insert
BEFORE INSERT ON stockout_route_fulfilled_evidence
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_route_order_intents i
  JOIN stockout_referral_routes r ON r.id=i.route_id
  JOIN orders o ON o.id=i.order_id
  JOIN commission_allocations a ON a.order_id=o.id
  JOIN products p ON p.id=o.product_id
  JOIN canonical_product_identities c ON c.id=i.canonical_product_id
  WHERE i.id=NEW.route_intent_id
    AND i.route_id=NEW.route_id
    AND i.order_id=NEW.order_id
    AND r.id=NEW.route_id
    AND o.status='fulfilled'
    AND o.product_id=i.receiving_product_id
    AND o.merchant_id=i.receiving_merchant_id
    AND o.canonical_product_id=i.canonical_product_id
    AND a.id=NEW.allocation_id
    AND a.order_id=o.id
    AND p.owner_id=i.receiving_merchant_id
    AND p.canonical_product_id=i.canonical_product_id
    AND c.verification_status='verified'
    AND NEW.canonical_product_id=i.canonical_product_id
    AND NEW.receiving_product_id=i.receiving_product_id
    AND NEW.receiving_merchant_id=i.receiving_merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'fulfilled route evidence requires matching fulfilled order and allocation');
END;

CREATE TRIGGER trg_stockout_route_fulfilled_evidence_immutable
BEFORE UPDATE ON stockout_route_fulfilled_evidence
BEGIN
  SELECT RAISE(ABORT, 'fulfilled route evidence is immutable');
END;

CREATE TRIGGER trg_stockout_route_fulfilled_evidence_no_delete
BEFORE DELETE ON stockout_route_fulfilled_evidence
BEGIN
  SELECT RAISE(ABORT, 'fulfilled route evidence is append-only');
END;

CREATE TRIGGER trg_stockout_route_fulfilled_evidence_no_replace
BEFORE INSERT ON stockout_route_fulfilled_evidence
WHEN EXISTS (
  SELECT 1 FROM stockout_route_fulfilled_evidence existing
  WHERE existing.id=NEW.id
     OR existing.order_id=NEW.order_id
     OR existing.allocation_id=NEW.allocation_id
     OR existing.route_intent_id=NEW.route_intent_id
)
BEGIN
  SELECT RAISE(ABORT, 'stockout fulfilled route evidence identities cannot be replaced');
END;

CREATE TRIGGER trg_stockout_route_legacy_hop_link_valid
BEFORE INSERT ON stockout_route_legacy_hop_links
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN stockout_route_hops h ON h.id=NEW.hop_id AND h.chain_id=NEW.chain_id
  WHERE r.id=NEW.route_id
    AND r.original_product_id=h.source_product_id
    AND r.original_merchant_id=h.source_merchant_id
    AND r.receiving_product_id=h.receiving_product_id
    AND r.receiving_merchant_id=h.receiving_merchant_id
    AND r.canonical_product_id=h.canonical_product_id
    AND r.manufacturing_year=h.manufacturing_year
    AND r.source_restock_epoch=h.source_restock_epoch
    AND r.receiving_restock_epoch=h.receiving_restock_epoch
    AND r.source_restock_epoch IS NOT NULL
    AND r.receiving_restock_epoch IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'legacy route compatibility link must match its exact sequential hop identity and both restock epochs');
END;

CREATE TRIGGER trg_stockout_route_legacy_hop_link_immutable
BEFORE UPDATE ON stockout_route_legacy_hop_links
BEGIN
  SELECT RAISE(ABORT, 'legacy route hop link is immutable');
END;

CREATE TRIGGER trg_stockout_route_legacy_hop_link_no_delete
BEFORE DELETE ON stockout_route_legacy_hop_links
BEGIN
  SELECT RAISE(ABORT, 'legacy route hop links are append-only');
END;

CREATE TRIGGER trg_stockout_route_legacy_hop_links_no_replace
BEFORE INSERT ON stockout_route_legacy_hop_links
WHEN EXISTS (
  SELECT 1 FROM stockout_route_legacy_hop_links existing
  WHERE existing.route_id=NEW.route_id
     OR existing.hop_id=NEW.hop_id
)
BEGIN
  SELECT RAISE(ABORT, 'legacy hop link identities cannot be replaced');
END;

CREATE TRIGGER trg_stockout_horizontal_entitlement_cap
BEFORE INSERT ON stockout_horizontal_entitlements
WHEN
  (SELECT COUNT(*) FROM stockout_horizontal_entitlements existing
   WHERE existing.beneficiary_merchant_id=NEW.beneficiary_merchant_id
     AND existing.canonical_product_id=NEW.canonical_product_id
     AND existing.restock_epoch=NEW.restock_epoch)>=3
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

CREATE TRIGGER trg_stockout_horizontal_entitlement_immutable
BEFORE UPDATE ON stockout_horizontal_entitlements
BEGIN
  SELECT RAISE(ABORT, 'horizontal referral entitlement evidence is immutable');
END;

CREATE TRIGGER trg_stockout_horizontal_entitlement_no_delete
BEFORE DELETE ON stockout_horizontal_entitlements
BEGIN
  SELECT RAISE(ABORT, 'horizontal referral entitlement evidence is append-only');
END;

CREATE TRIGGER trg_stockout_horizontal_entitlements_no_replace
BEFORE INSERT ON stockout_horizontal_entitlements
WHEN EXISTS (
  SELECT 1 FROM stockout_horizontal_entitlements existing
  WHERE existing.id=NEW.id OR existing.reward_id=NEW.reward_id
)
BEGIN
  SELECT RAISE(ABORT, 'horizontal entitlement identities cannot be replaced');
END;
