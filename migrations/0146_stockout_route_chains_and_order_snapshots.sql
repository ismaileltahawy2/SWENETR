-- Immutable sequential stockout route chains and order-specific route snapshots.
-- Additive only: legacy product-level route attempts are deliberately not backfilled
-- because they do not prove source-to-previous-receiver lineage.

CREATE TABLE IF NOT EXISTS stockout_route_chains (
  id TEXT PRIMARY KEY,
  root_product_id TEXT NOT NULL REFERENCES products(id),
  root_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL CHECK (length(trim(manufacturing_year)) BETWEEN 4 AND 10),
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  creation_source TEXT NOT NULL CHECK (creation_source IN ('manual','system_recommended')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (id, canonical_product_id, manufacturing_year)
);

CREATE INDEX IF NOT EXISTS idx_stockout_route_chains_root
  ON stockout_route_chains(root_product_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_chain_verified_insert
BEFORE INSERT ON stockout_route_chains
WHEN NOT EXISTS (
  SELECT 1
  FROM products p
  JOIN users u ON u.id = p.owner_id AND u.role = 'merchant'
  JOIN canonical_product_identities c ON c.id = p.canonical_product_id
  WHERE p.id = NEW.root_product_id
    AND p.owner_id = NEW.root_merchant_id
    AND NEW.created_by_user_id = NEW.root_merchant_id
    AND p.canonical_product_id = NEW.canonical_product_id
    AND json_extract(c.canonical_key, '$[2]') = NEW.manufacturing_year
    AND c.verification_status = 'verified'
    AND p.status = 'active'
    AND p.deleted_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route chain requires authenticated root merchant and verified canonical product');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_chain_immutable
BEFORE UPDATE ON stockout_route_chains
BEGIN
  SELECT RAISE(ABORT, 'stockout route chain identity is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_chain_no_delete
BEFORE DELETE ON stockout_route_chains
BEGIN
  SELECT RAISE(ABORT, 'stockout route chains are append-only');
END;

CREATE TABLE IF NOT EXISTS stockout_route_hops (
  id TEXT PRIMARY KEY,
  chain_id TEXT NOT NULL REFERENCES stockout_route_chains(id),
  sequence_no INTEGER NOT NULL CHECK (sequence_no BETWEEN 1 AND 3),
  parent_hop_id TEXT REFERENCES stockout_route_hops(id),
  source_product_id TEXT NOT NULL REFERENCES products(id),
  source_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL CHECK (length(trim(manufacturing_year)) BETWEEN 4 AND 10),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  creation_source TEXT NOT NULL CHECK (creation_source IN ('manual','system_recommended')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (chain_id, sequence_no),
  UNIQUE (chain_id, receiving_merchant_id),
  UNIQUE (chain_id, id),
  CHECK (source_product_id <> receiving_product_id),
  CHECK (source_merchant_id <> receiving_merchant_id),
  CHECK (
    (sequence_no = 1 AND parent_hop_id IS NULL)
    OR (sequence_no > 1 AND parent_hop_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_stockout_route_hops_chain_order
  ON stockout_route_hops(chain_id, sequence_no);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hop_verified_insert
BEFORE INSERT ON stockout_route_hops
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_route_chains ch
  JOIN products src ON src.id = NEW.source_product_id
  JOIN users src_owner ON src_owner.id = src.owner_id AND src_owner.role = 'merchant'
  JOIN products dst ON dst.id = NEW.receiving_product_id
  JOIN users dst_owner ON dst_owner.id = dst.owner_id AND dst_owner.role = 'merchant'
  JOIN canonical_product_identities c ON c.id = NEW.canonical_product_id
  WHERE ch.id = NEW.chain_id
    AND ch.canonical_product_id = NEW.canonical_product_id
    AND ch.manufacturing_year = NEW.manufacturing_year
    AND src.owner_id = NEW.source_merchant_id
    AND dst.owner_id = NEW.receiving_merchant_id
    AND NEW.actor_user_id = NEW.source_merchant_id
    AND src.stock = 0
    AND src.status = 'active'
    AND src.deleted_at IS NULL
    AND dst.stock > 0
    AND dst.status = 'active'
    AND dst.deleted_at IS NULL
    AND src.canonical_product_id = NEW.canonical_product_id
    AND dst.canonical_product_id = NEW.canonical_product_id
    AND json_extract(c.canonical_key, '$[2]') = NEW.manufacturing_year
    AND c.verification_status = 'verified'
    AND (
      (NEW.sequence_no = 1
        AND NEW.parent_hop_id IS NULL
        AND NEW.source_product_id = ch.root_product_id
        AND NEW.source_merchant_id = ch.root_merchant_id)
      OR
      (NEW.sequence_no > 1
        AND EXISTS (
          SELECT 1 FROM stockout_route_hops parent
          WHERE parent.id = NEW.parent_hop_id
            AND parent.chain_id = NEW.chain_id
            AND parent.sequence_no = NEW.sequence_no - 1
            AND parent.receiving_product_id = NEW.source_product_id
            AND parent.receiving_merchant_id = NEW.source_merchant_id
        )
        AND (SELECT COUNT(*) FROM stockout_route_hops prior
             WHERE prior.chain_id = NEW.chain_id) = NEW.sequence_no - 1)
    )
    AND NOT EXISTS (
      SELECT 1 FROM stockout_route_hops prior
      WHERE prior.chain_id = NEW.chain_id
        AND (prior.source_merchant_id = NEW.receiving_merchant_id
          OR prior.receiving_product_id = NEW.receiving_product_id)
    )
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route hop requires the exact previous receiver, verified identity, stockout source, and available receiver');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hop_immutable
BEFORE UPDATE ON stockout_route_hops
BEGIN
  SELECT RAISE(ABORT, 'stockout route hop identity is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hop_no_delete
BEFORE DELETE ON stockout_route_hops
BEGIN
  SELECT RAISE(ABORT, 'stockout route hops are append-only');
END;

-- Explicit compatibility link: each legacy route row maps to exactly one
-- authenticated chain hop. This does not infer links for pre-migration rows.
CREATE TABLE IF NOT EXISTS stockout_route_legacy_hop_links (
  route_id TEXT PRIMARY KEY REFERENCES stockout_referral_routes(id),
  chain_id TEXT NOT NULL,
  hop_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (chain_id, hop_id)
    REFERENCES stockout_route_hops(chain_id, id)
);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_legacy_hop_link_valid
BEFORE INSERT ON stockout_route_legacy_hop_links
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN stockout_route_hops h
    ON h.id=NEW.hop_id AND h.chain_id=NEW.chain_id
  WHERE r.id=NEW.route_id
    AND r.original_product_id=h.source_product_id
    AND r.original_merchant_id=h.source_merchant_id
    AND r.receiving_product_id=h.receiving_product_id
    AND r.receiving_merchant_id=h.receiving_merchant_id
    AND r.canonical_product_id=h.canonical_product_id
    AND r.manufacturing_year=h.manufacturing_year
)
BEGIN
  SELECT RAISE(ABORT, 'legacy route compatibility link must match its exact sequential hop');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_legacy_hop_link_immutable
BEFORE UPDATE ON stockout_route_legacy_hop_links
BEGIN
  SELECT RAISE(ABORT, 'legacy route hop link is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_legacy_hop_link_no_delete
BEFORE DELETE ON stockout_route_legacy_hop_links
BEGIN
  SELECT RAISE(ABORT, 'legacy route hop links are append-only');
END;

-- Route-chain sequence, not the legacy per-source-product attempt counter,
-- determines when the original chain listing is hidden. Preserve old behavior for
-- pre-migration route rows that have no explicit hop link.
DROP TRIGGER IF EXISTS trg_stockout_route_hide_requires_final_notified_attempt;
CREATE TRIGGER trg_stockout_route_hide_requires_final_notified_attempt
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status = 'listing_hidden'
  AND NOT (
    OLD.route_status = 'restock_notified'
    AND (
      EXISTS (
        SELECT 1
        FROM stockout_route_legacy_hop_links l
        JOIN stockout_route_hops h
          ON h.id=l.hop_id AND h.chain_id=l.chain_id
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

DROP TRIGGER IF EXISTS trg_stockout_final_route_hides_origin_product;
CREATE TRIGGER trg_stockout_final_route_hides_origin_product
AFTER UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status = 'listing_hidden'
  AND OLD.route_status <> 'listing_hidden'
  AND (
    EXISTS (
      SELECT 1
      FROM stockout_route_legacy_hop_links l
      JOIN stockout_route_hops h
        ON h.id=l.hop_id AND h.chain_id=l.chain_id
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

-- One immutable snapshot per order. Child rows persist the exact ordered hop IDs.
CREATE TABLE IF NOT EXISTS stockout_route_order_snapshots (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  chain_id TEXT NOT NULL REFERENCES stockout_route_chains(id),
  terminal_hop_id TEXT NOT NULL REFERENCES stockout_route_hops(id),
  hop_count INTEGER NOT NULL CHECK (hop_count BETWEEN 1 AND 3),
  root_product_id TEXT NOT NULL REFERENCES products(id),
  root_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (id, order_id, chain_id),
  FOREIGN KEY (chain_id, canonical_product_id, manufacturing_year)
    REFERENCES stockout_route_chains(id, canonical_product_id, manufacturing_year)
);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_order_snapshot_valid_insert
BEFORE INSERT ON stockout_route_order_snapshots
WHEN NOT EXISTS (
  SELECT 1
  FROM orders o
  JOIN stockout_route_chains ch ON ch.id = NEW.chain_id
  JOIN stockout_route_hops terminal
    ON terminal.id = NEW.terminal_hop_id
   AND terminal.chain_id = ch.id
   AND terminal.sequence_no = NEW.hop_count
  WHERE o.id = NEW.order_id
    AND o.status = 'pending'
    AND o.product_id = terminal.receiving_product_id
    AND o.merchant_id = terminal.receiving_merchant_id
    AND o.canonical_product_id = ch.canonical_product_id
    AND NEW.root_product_id = ch.root_product_id
    AND NEW.root_merchant_id = ch.root_merchant_id
    AND NEW.canonical_product_id = ch.canonical_product_id
    AND NEW.manufacturing_year = ch.manufacturing_year
    AND (SELECT COUNT(*) FROM stockout_route_hops h
         WHERE h.chain_id = ch.id AND h.sequence_no <= NEW.hop_count) = NEW.hop_count
)
BEGIN
  SELECT RAISE(ABORT, 'stockout order snapshot requires a pending order and complete verified route terminal');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_order_snapshot_immutable
BEFORE UPDATE ON stockout_route_order_snapshots
BEGIN
  SELECT RAISE(ABORT, 'stockout order route snapshot is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_order_snapshot_no_delete
BEFORE DELETE ON stockout_route_order_snapshots
BEGIN
  SELECT RAISE(ABORT, 'stockout order route snapshots are append-only');
END;

CREATE TABLE IF NOT EXISTS stockout_route_order_snapshot_hops (
  order_id TEXT NOT NULL REFERENCES orders(id),
  sequence_no INTEGER NOT NULL CHECK (sequence_no BETWEEN 1 AND 3),
  snapshot_id TEXT NOT NULL,
  chain_id TEXT NOT NULL,
  hop_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (order_id, sequence_no),
  UNIQUE (order_id, hop_id),
  FOREIGN KEY (snapshot_id, order_id, chain_id)
    REFERENCES stockout_route_order_snapshots(id, order_id, chain_id),
  FOREIGN KEY (chain_id, hop_id)
    REFERENCES stockout_route_hops(chain_id, id)
);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_snapshot_hop_valid_insert
BEFORE INSERT ON stockout_route_order_snapshot_hops
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_route_order_snapshots s
  JOIN stockout_route_hops h
    ON h.id = NEW.hop_id
   AND h.chain_id = s.chain_id
   AND h.sequence_no = NEW.sequence_no
  WHERE s.id = NEW.snapshot_id
    AND s.order_id = NEW.order_id
    AND s.chain_id = NEW.chain_id
    AND NEW.sequence_no <= s.hop_count
    AND (
      (NEW.sequence_no = 1 AND h.parent_hop_id IS NULL)
      OR EXISTS (
        SELECT 1 FROM stockout_route_order_snapshot_hops prev
        WHERE prev.order_id = NEW.order_id
          AND prev.sequence_no = NEW.sequence_no - 1
          AND EXISTS (
            SELECT 1 FROM stockout_route_hops ph
            WHERE ph.id = prev.hop_id
              AND h.parent_hop_id = ph.id
          )
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'stockout order snapshot hop must be the exact contiguous chain hop');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_snapshot_hop_immutable
BEFORE UPDATE ON stockout_route_order_snapshot_hops
BEGIN
  SELECT RAISE(ABORT, 'stockout order snapshot hop is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_snapshot_hop_no_delete
BEFORE DELETE ON stockout_route_order_snapshot_hops
BEGIN
  SELECT RAISE(ABORT, 'stockout order snapshot hops are append-only');
END;

-- Fulfillment evidence can only be written once the full immutable snapshot,
-- its exact ordered children, the fulfilled order, and its allocation exist.
CREATE TABLE IF NOT EXISTS stockout_route_order_fulfillment_evidence (
  id TEXT PRIMARY KEY,
  snapshot_id TEXT NOT NULL UNIQUE REFERENCES stockout_route_order_snapshots(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id),
  chain_id TEXT NOT NULL REFERENCES stockout_route_chains(id),
  terminal_hop_id TEXT NOT NULL REFERENCES stockout_route_hops(id),
  hop_count INTEGER NOT NULL CHECK (hop_count BETWEEN 1 AND 3),
  evidence_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (snapshot_id, order_id, chain_id)
    REFERENCES stockout_route_order_snapshots(id, order_id, chain_id)
);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_order_fulfillment_evidence_valid
BEFORE INSERT ON stockout_route_order_fulfillment_evidence
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_route_order_snapshots s
  JOIN orders o ON o.id = s.order_id
  JOIN commission_allocations a ON a.order_id = o.id
  WHERE s.id = NEW.snapshot_id
    AND s.order_id = NEW.order_id
    AND s.chain_id = NEW.chain_id
    AND s.terminal_hop_id = NEW.terminal_hop_id
    AND s.hop_count = NEW.hop_count
    AND o.status = 'fulfilled'
    AND a.id = NEW.allocation_id
    AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh
         WHERE sh.snapshot_id = s.id
           AND sh.order_id = s.order_id
           AND sh.chain_id = s.chain_id) = s.hop_count
    AND EXISTS (
      SELECT 1 FROM stockout_route_order_snapshot_hops terminal_snapshot_hop
      WHERE terminal_snapshot_hop.snapshot_id = s.id
        AND terminal_snapshot_hop.order_id = s.order_id
        AND terminal_snapshot_hop.chain_id = s.chain_id
        AND terminal_snapshot_hop.sequence_no = s.hop_count
        AND terminal_snapshot_hop.hop_id = s.terminal_hop_id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM stockout_route_order_snapshot_hops sh
      JOIN stockout_route_hops h ON h.id = sh.hop_id
      WHERE sh.snapshot_id = s.id
        AND (sh.sequence_no <> h.sequence_no OR h.chain_id <> s.chain_id)
    )
)
BEGIN
  SELECT RAISE(ABORT, 'stockout fulfillment evidence requires the exact complete order route snapshot and allocation');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_order_fulfillment_evidence_immutable
BEFORE UPDATE ON stockout_route_order_fulfillment_evidence
BEGIN
  SELECT RAISE(ABORT, 'stockout route fulfillment evidence is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_order_fulfillment_evidence_no_delete
BEFORE DELETE ON stockout_route_order_fulfillment_evidence
BEGIN
  SELECT RAISE(ABORT, 'stockout route fulfillment evidence is append-only');
END;
