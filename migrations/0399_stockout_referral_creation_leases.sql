-- Serialize concurrent referral attempts for the lifetime of one original product listing.
-- The episode ID is retained as request provenance, not as a second lease namespace.
-- The lease is coordination metadata only; route and notification evidence remain in their
-- existing append-only ledgers. A bounded expiry recovers from a Worker crash.
CREATE TABLE stockout_referral_creation_leases (
  original_product_id TEXT NOT NULL REFERENCES products(id),
  stockout_episode_id TEXT NOT NULL REFERENCES merchant_product_stockout_episodes(id),
  lease_token TEXT NOT NULL UNIQUE CHECK (length(trim(lease_token)) > 0),
  expires_at INTEGER NOT NULL CHECK (expires_at > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (original_product_id)
);

CREATE INDEX idx_stockout_referral_creation_leases_expiry
  ON stockout_referral_creation_leases(expires_at);
