-- Dedicated TAHAWY-only V3 referral hold ledger.
-- A hold is an accounting reservation only: it is not a payout, conversion, or FX event.
-- The ledger is intentionally separate from commission_reserves (cash minor units).

DROP TRIGGER IF EXISTS trg_referral_v3_enrollment_requires_positive_pool;
CREATE TRIGGER trg_referral_v3_enrollment_requires_positive_pool
BEFORE INSERT ON commission_referral_v3_policy_enrollments
WHEN NEW.vertical_source_pool_minor + NEW.horizontal_source_pool_minor <= 0
 AND NEW.vertical_source_pool_tahawy='0'
 AND NEW.horizontal_source_pool_tahawy='0'
BEGIN
  SELECT RAISE(ABORT,'V3 enrollment requires a positive cash or TAHAWY referral source pool');
END;

CREATE TABLE commission_referral_v3_tahawy_holds (
  id TEXT PRIMARY KEY,
  enrollment_id TEXT NOT NULL UNIQUE REFERENCES commission_referral_v3_policy_enrollments(id),
  evidence_snapshot_id TEXT NOT NULL UNIQUE REFERENCES commission_referral_v3_evidence_snapshots(id),
  allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  policy_version TEXT NOT NULL
    CHECK(policy_version='referral-channel-v3-sole-available-mechanism-transfer'),
  vertical_source_pool_tahawy TEXT NOT NULL
    CHECK(length(vertical_source_pool_tahawy)>0
      AND vertical_source_pool_tahawy NOT GLOB '*[^0-9]*'
      AND (vertical_source_pool_tahawy='0' OR substr(vertical_source_pool_tahawy,1,1)<>'0')),
  horizontal_source_pool_tahawy TEXT NOT NULL
    CHECK(length(horizontal_source_pool_tahawy)>0
      AND horizontal_source_pool_tahawy NOT GLOB '*[^0-9]*'
      AND (horizontal_source_pool_tahawy='0' OR substr(horizontal_source_pool_tahawy,1,1)<>'0')),
  evidence_snapshot_sha256 TEXT NOT NULL
    CHECK(length(evidence_snapshot_sha256)=64
      AND evidence_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing','held')),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  held_at TEXT,
  CHECK(vertical_source_pool_tahawy<>'0' OR horizontal_source_pool_tahawy<>'0')
);

CREATE TRIGGER trg_referral_v3_tahawy_hold_insert_guard
BEFORE INSERT ON commission_referral_v3_tahawy_holds
WHEN NEW.id<>'referral-v3-tahawy-hold:' || NEW.allocation_id
  OR NEW.idempotency_key<>'referral-v3-tahawy-hold:' || NEW.allocation_id
  OR NEW.status<>'preparing' OR NEW.held_at IS NOT NULL
  OR NOT EXISTS (
    SELECT 1
    FROM commission_referral_v3_policy_enrollments e
    JOIN commission_referral_v3_evidence_snapshots s ON s.enrollment_id=e.id
    JOIN commission_allocations a ON a.id=e.allocation_id
    JOIN orders o ON o.id=e.order_id
    WHERE e.id=NEW.enrollment_id
      AND s.id=NEW.evidence_snapshot_id
      AND s.snapshot_sha256=NEW.evidence_snapshot_sha256
      AND e.allocation_id=NEW.allocation_id
      AND e.order_id=NEW.order_id
      AND e.policy_version=NEW.policy_version
      AND a.id=NEW.allocation_id
      AND a.order_id=NEW.order_id
      AND a.referral_share_minor=0
      AND a.referral_tree_share_minor=0
      AND a.transaction_referral_share_minor=0
      AND e.vertical_source_pool_minor=0
      AND e.horizontal_source_pool_minor=0
      AND e.vertical_source_pool_tahawy=NEW.vertical_source_pool_tahawy
      AND e.horizontal_source_pool_tahawy=NEW.horizontal_source_pool_tahawy
      AND a.referral_tree_share_tahawy=NEW.vertical_source_pool_tahawy
      AND a.transaction_referral_share_tahawy=NEW.horizontal_source_pool_tahawy
      AND o.status='fulfilled'
      AND NOT EXISTS (
        SELECT 1 FROM commission_reserves r
        WHERE r.allocation_id=NEW.allocation_id AND r.bucket_key='referral'
      )
      AND NOT EXISTS (
        SELECT 1 FROM commission_referral_settlements x WHERE x.allocation_id=NEW.allocation_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM commission_reserve_reclassifications x WHERE x.allocation_id=NEW.allocation_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM referral_tree_rewards x WHERE x.allocation_id=NEW.allocation_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM transaction_referral_rewards x WHERE x.allocation_id=NEW.allocation_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM budget_surplus_entries x
        WHERE x.allocation_id=NEW.allocation_id AND x.bucket_key='referral'
      )
      AND NOT EXISTS (
        SELECT 1 FROM budget_surplus_tahawy_entries x
        WHERE x.allocation_id=NEW.allocation_id
          AND x.component_key IN ('referral_tree','transaction_referral')
      )
  )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY-only hold must bind one fulfilled, cashless V3 allocation and its exact immutable evidence snapshot');
END;

CREATE TABLE commission_referral_v3_tahawy_hold_lines (
  id TEXT PRIMARY KEY,
  hold_id TEXT NOT NULL REFERENCES commission_referral_v3_tahawy_holds(id),
  source_mechanism TEXT NOT NULL CHECK(source_mechanism IN ('vertical','horizontal')),
  amount_tahawy TEXT NOT NULL
    CHECK(length(amount_tahawy)>0
      AND amount_tahawy NOT GLOB '*[^0-9]*'
      AND (amount_tahawy='0' OR substr(amount_tahawy,1,1)<>'0')
      AND amount_tahawy<>'0'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(hold_id,source_mechanism),
  CHECK(idempotency_key='referral-v3-tahawy-hold-line:' || hold_id || ':' || source_mechanism)
);

CREATE TRIGGER trg_referral_v3_tahawy_hold_line_insert_guard
BEFORE INSERT ON commission_referral_v3_tahawy_hold_lines
WHEN NEW.id<>'referral-v3-tahawy-hold-line:' || NEW.hold_id || ':' || NEW.source_mechanism
 OR NOT EXISTS (
  SELECT 1 FROM commission_referral_v3_tahawy_holds h
  WHERE h.id=NEW.hold_id AND h.status='preparing'
    AND NEW.amount_tahawy=CASE NEW.source_mechanism
      WHEN 'vertical' THEN h.vertical_source_pool_tahawy
      ELSE h.horizontal_source_pool_tahawy
    END
    AND NEW.amount_tahawy<>'0'
)
BEGIN
  SELECT RAISE(ABORT,'TAHAWY hold line must reserve the exact positive immutable source pool');
END;

CREATE TRIGGER trg_referral_v3_tahawy_hold_commit_guard
BEFORE UPDATE OF status ON commission_referral_v3_tahawy_holds
WHEN OLD.status='preparing' AND NEW.status='held'
 AND (
   NEW.held_at IS NULL
   OR length(NEW.held_at)<>19
   OR datetime(NEW.held_at) IS NULL
   OR datetime(NEW.held_at)<>NEW.held_at
   OR (
     NEW.vertical_source_pool_tahawy<>'0'
     AND NOT EXISTS (
       SELECT 1 FROM commission_referral_v3_tahawy_hold_lines l
       WHERE l.hold_id=NEW.id AND l.source_mechanism='vertical'
         AND l.amount_tahawy=NEW.vertical_source_pool_tahawy
     )
   )
   OR (
     NEW.vertical_source_pool_tahawy='0'
     AND EXISTS (
       SELECT 1 FROM commission_referral_v3_tahawy_hold_lines l
       WHERE l.hold_id=NEW.id AND l.source_mechanism='vertical'
     )
   )
   OR (
     NEW.horizontal_source_pool_tahawy<>'0'
     AND NOT EXISTS (
       SELECT 1 FROM commission_referral_v3_tahawy_hold_lines l
       WHERE l.hold_id=NEW.id AND l.source_mechanism='horizontal'
         AND l.amount_tahawy=NEW.horizontal_source_pool_tahawy
     )
   )
   OR (
     NEW.horizontal_source_pool_tahawy='0'
     AND EXISTS (
       SELECT 1 FROM commission_referral_v3_tahawy_hold_lines l
       WHERE l.hold_id=NEW.id AND l.source_mechanism='horizontal'
     )
   )
   OR (SELECT COUNT(*) FROM commission_referral_v3_tahawy_hold_lines l WHERE l.hold_id=NEW.id)
      <> (CASE WHEN NEW.vertical_source_pool_tahawy<>'0' THEN 1 ELSE 0 END
        + CASE WHEN NEW.horizontal_source_pool_tahawy<>'0' THEN 1 ELSE 0 END)
 )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY hold can become held only after exact vertical and horizontal source-pool reservation');
END;

CREATE TRIGGER trg_referral_v3_tahawy_hold_facts_immutable
BEFORE UPDATE ON commission_referral_v3_tahawy_holds
WHEN OLD.status<>'preparing' OR NEW.status<>'held'
  OR NEW.id IS NOT OLD.id
  OR NEW.enrollment_id IS NOT OLD.enrollment_id
  OR NEW.evidence_snapshot_id IS NOT OLD.evidence_snapshot_id
  OR NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.policy_version IS NOT OLD.policy_version
  OR NEW.vertical_source_pool_tahawy IS NOT OLD.vertical_source_pool_tahawy
  OR NEW.horizontal_source_pool_tahawy IS NOT OLD.horizontal_source_pool_tahawy
  OR NEW.evidence_snapshot_sha256 IS NOT OLD.evidence_snapshot_sha256
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.held_at IS NULL
BEGIN
  SELECT RAISE(ABORT,'TAHAWY hold identity and source facts are immutable');
END;

CREATE TRIGGER trg_referral_v3_tahawy_hold_no_delete
BEFORE DELETE ON commission_referral_v3_tahawy_holds
BEGIN
  SELECT RAISE(ABORT,'TAHAWY holds are append-only');
END;

CREATE TRIGGER trg_referral_v3_tahawy_hold_line_immutable
BEFORE UPDATE ON commission_referral_v3_tahawy_hold_lines
BEGIN
  SELECT RAISE(ABORT,'TAHAWY hold lines are immutable');
END;

CREATE TRIGGER trg_referral_v3_tahawy_hold_line_no_delete
BEFORE DELETE ON commission_referral_v3_tahawy_hold_lines
BEGIN
  SELECT RAISE(ABORT,'TAHAWY hold lines are append-only');
END;

CREATE INDEX idx_referral_v3_tahawy_holds_order
  ON commission_referral_v3_tahawy_holds(order_id,created_at);
