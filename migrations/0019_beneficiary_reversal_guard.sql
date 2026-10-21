-- Fail-closed guard primitives for cumulative beneficiary reversals.
-- This migration intentionally does NOT enable a payout/settlement path.
-- The application writer in src/lib/commerce/beneficiary-reversal.ts uses BigInt
-- and a single D1 batch; its local D1 tests live in tests/d1/atomicity-worker.ts.
-- Those tests must pass on the exact candidate commit before release. Existing
-- historical rows are not silently reconciled.
--
-- Amounts remain canonical decimal TEXT: never use SQLite SUM/CAST or Number.
CREATE TABLE IF NOT EXISTS beneficiary_reversal_guards (
  original_entry_id TEXT PRIMARY KEY
    REFERENCES beneficiary_ledger_entries(id),
  reversed_units TEXT NOT NULL DEFAULT '0'
    CHECK (
      reversed_units = '0'
      OR (
        reversed_units <> ''
        AND reversed_units NOT GLOB '*[^0-9]*'
        AND substr(reversed_units, 1, 1) BETWEEN '1' AND '9'
      )
    ),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  pending_operation_id TEXT UNIQUE,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS beneficiary_reversal_operations (
  operation_id TEXT PRIMARY KEY,
  original_entry_id TEXT NOT NULL
    REFERENCES beneficiary_ledger_entries(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  reversal_entry_id TEXT NOT NULL UNIQUE,
  amount_units TEXT NOT NULL CHECK (
    amount_units <> ''
    AND amount_units <> '0'
    AND amount_units NOT GLOB '*[^0-9]*'
    AND substr(amount_units, 1, 1) BETWEEN '1' AND '9'
  ),
  proposed_reversed_units TEXT NOT NULL CHECK (
    proposed_reversed_units <> ''
    AND proposed_reversed_units <> '0'
    AND proposed_reversed_units NOT GLOB '*[^0-9]*'
    AND substr(proposed_reversed_units, 1, 1) BETWEEN '1' AND '9'
  ),
  expected_version INTEGER NOT NULL CHECK (expected_version >= 0),
  beneficiary_id TEXT NOT NULL REFERENCES users(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  mechanism TEXT NOT NULL CHECK (mechanism IN (
    'generation_tree', 'merchant_reroute', 'association', 'project', 'compensation'
  )),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  currency_minor_exponent INTEGER NOT NULL CHECK (currency_minor_exponent BETWEEN 0 AND 4),
  units_per_minor_unit TEXT NOT NULL CHECK (units_per_minor_unit = '100000000'),
  scale_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'committed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  committed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_beneficiary_reversal_operations_original
  ON beneficiary_reversal_operations(original_entry_id, expected_version);

-- A guard may be initialized automatically only for an earning with no existing
-- reversal history. Historical reversal rows require explicit exact reconciliation.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_reversal_guard_initialize_clean
BEFORE INSERT ON beneficiary_reversal_guards
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM beneficiary_ledger_entries e
      WHERE e.id = NEW.original_entry_id AND e.entry_kind = 'earning'
    )
      OR EXISTS (
        SELECT 1 FROM beneficiary_ledger_entries r
        WHERE r.entry_kind = 'reversal' AND r.reverses_entry_id = NEW.original_entry_id
      )
      OR NEW.reversed_units <> '0'
      OR NEW.version <> 0
      OR NEW.pending_operation_id IS NOT NULL
      THEN RAISE(ABORT, 'guard initialization requires an earning with no reversal history and a zero baseline')
  END;
END;

-- Guard state may only advance for a matching operation, or clear a token after
-- that exact operation commits. This also blocks same-version balance edits.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_reversal_guard_state_integrity
BEFORE UPDATE ON beneficiary_reversal_guards
WHEN NEW.version = OLD.version
BEGIN
  SELECT CASE
    WHEN NEW.original_entry_id IS NOT OLD.original_entry_id
      OR NEW.reversed_units <> OLD.reversed_units
      OR OLD.pending_operation_id IS NULL
      OR NEW.pending_operation_id IS NOT NULL
      OR NOT EXISTS (
        SELECT 1 FROM beneficiary_reversal_operations op
        WHERE op.operation_id = OLD.pending_operation_id
          AND op.original_entry_id = OLD.original_entry_id
          AND op.status = 'committed'
          AND op.proposed_reversed_units = OLD.reversed_units
      )
      THEN RAISE(ABORT, 'guard token may only be cleared after its matching operation commits')
  END;
END;

-- Operation payload is immutable. The only allowed update is pending -> committed
-- after the matching reversal exists; no operation may be deleted.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_reversal_operation_immutable
BEFORE UPDATE ON beneficiary_reversal_operations
WHEN NEW.operation_id IS NOT OLD.operation_id
  OR NEW.original_entry_id IS NOT OLD.original_entry_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.reversal_entry_id IS NOT OLD.reversal_entry_id
  OR NEW.amount_units IS NOT OLD.amount_units
  OR NEW.proposed_reversed_units IS NOT OLD.proposed_reversed_units
  OR NEW.expected_version IS NOT OLD.expected_version
  OR NEW.beneficiary_id IS NOT OLD.beneficiary_id
  OR NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.mechanism IS NOT OLD.mechanism
  OR NEW.currency IS NOT OLD.currency
  OR NEW.currency_minor_exponent IS NOT OLD.currency_minor_exponent
  OR NEW.units_per_minor_unit IS NOT OLD.units_per_minor_unit
  OR NEW.scale_version IS NOT OLD.scale_version
  OR NEW.created_at IS NOT OLD.created_at
  OR (NEW.status = OLD.status AND NEW.committed_at IS NOT OLD.committed_at)
  OR (NEW.status <> OLD.status AND NOT (OLD.status = 'pending' AND NEW.status = 'committed'))
BEGIN
  SELECT RAISE(ABORT, 'reversal operation payload is immutable');
END;

-- An operation can only be prepared against a reconciled guard for the exact
-- original earning and current version. The trusted writer must calculate the
-- proposed cumulative decimal string with BigInt and must check the exact
-- complete ledger slice before inserting the operation.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_reversal_operation_validate
BEFORE INSERT ON beneficiary_reversal_operations
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM beneficiary_reversal_guards g
      JOIN beneficiary_ledger_entries e ON e.id = g.original_entry_id
      WHERE g.original_entry_id = NEW.original_entry_id
        AND e.entry_kind = 'earning'
        AND g.version = NEW.expected_version
        AND g.pending_operation_id IS NULL
        AND NEW.proposed_reversed_units = (
          WITH RECURSIVE decimal_add(i, carry, digits) AS (
            SELECT 1, 0, ''
            UNION ALL
            SELECT
              i + 1,
              CASE WHEN
                CAST(CASE WHEN i <= length(g.reversed_units) THEN substr(g.reversed_units, length(g.reversed_units) - i + 1, 1) ELSE '0' END AS INTEGER)
                + CAST(CASE WHEN i <= length(NEW.amount_units) THEN substr(NEW.amount_units, length(NEW.amount_units) - i + 1, 1) ELSE '0' END AS INTEGER)
                + carry >= 10
              THEN 1 ELSE 0 END,
              CAST((
                CAST(CASE WHEN i <= length(g.reversed_units) THEN substr(g.reversed_units, length(g.reversed_units) - i + 1, 1) ELSE '0' END AS INTEGER)
                + CAST(CASE WHEN i <= length(NEW.amount_units) THEN substr(NEW.amount_units, length(NEW.amount_units) - i + 1, 1) ELSE '0' END AS INTEGER)
                + carry
              ) % 10 AS TEXT) || digits
            FROM decimal_add
            WHERE i <= max(length(g.reversed_units), length(NEW.amount_units))
          )
          SELECT CASE WHEN carry = 1 THEN '1' || digits ELSE digits END
          FROM decimal_add
          ORDER BY i DESC
          LIMIT 1
        )
        AND (
          length(NEW.proposed_reversed_units) < length(e.amount_units)
          OR (
            length(NEW.proposed_reversed_units) = length(e.amount_units)
            AND NEW.proposed_reversed_units <= e.amount_units COLLATE BINARY
          )
        )
        AND e.beneficiary_id = NEW.beneficiary_id
        AND e.allocation_id = NEW.allocation_id
        AND e.mechanism = NEW.mechanism
        AND e.currency = NEW.currency
        AND e.currency_minor_exponent = NEW.currency_minor_exponent
        AND e.units_per_minor_unit = NEW.units_per_minor_unit
        AND e.scale_version = NEW.scale_version
        AND (
          length(NEW.proposed_reversed_units) < length(e.amount_units)
          OR (
            length(NEW.proposed_reversed_units) = length(e.amount_units)
            AND NEW.proposed_reversed_units <= e.amount_units COLLATE BINARY
          )
        )
    )
      THEN RAISE(ABORT, 'reversal operation requires a current reconciled guard and must remain within original earning')
  END;
END;

-- Only a matching pending operation may advance the guard. The writer must
-- compare the full ledger slice and calculate proposed_reversed_units with
-- BigInt before submitting the transaction.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_reversal_guard_advance
BEFORE UPDATE ON beneficiary_reversal_guards
WHEN NEW.version <> OLD.version
BEGIN
  SELECT CASE
    WHEN NEW.original_entry_id IS NOT OLD.original_entry_id
      OR NEW.version <> OLD.version + 1
      OR OLD.pending_operation_id IS NOT NULL
      OR NEW.pending_operation_id IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM beneficiary_reversal_operations op
        WHERE op.operation_id = NEW.pending_operation_id
          AND op.original_entry_id = OLD.original_entry_id
          AND op.expected_version = OLD.version
          AND op.status = 'pending'
          AND op.proposed_reversed_units = NEW.reversed_units
      )
      THEN RAISE(ABORT, 'guard advance requires a matching pending operation and next version')
  END;
END;

-- A reversal row is impossible without the exact active operation token and
-- guard state. This blocks direct SQL inserts and makes a failed guard CAS fail
-- closed even though a zero-row UPDATE does not abort a D1 batch by itself.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_reversal_requires_guard
BEFORE INSERT ON beneficiary_ledger_entries
WHEN NEW.entry_kind = 'reversal'
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM beneficiary_reversal_operations op
      JOIN beneficiary_reversal_guards g
        ON g.original_entry_id = op.original_entry_id
       AND g.pending_operation_id = op.operation_id
       AND g.version = op.expected_version + 1
       AND g.reversed_units = op.proposed_reversed_units
      WHERE op.status = 'pending'
        AND op.original_entry_id = NEW.reverses_entry_id
        AND op.idempotency_key = NEW.idempotency_key
        AND op.reversal_entry_id = NEW.id
        AND op.amount_units = NEW.amount_units
        AND op.beneficiary_id = NEW.beneficiary_id
        AND op.allocation_id = NEW.allocation_id
        AND op.mechanism = NEW.mechanism
        AND op.currency = NEW.currency
        AND op.currency_minor_exponent = NEW.currency_minor_exponent
        AND op.units_per_minor_unit = NEW.units_per_minor_unit
        AND op.scale_version = NEW.scale_version
    )
      THEN RAISE(ABORT, 'reversal requires a matching active guard operation')
  END;
END;

-- A pending operation may only be committed once its immutable ledger row
-- exists. The writer must mark the operation committed and clear the guard
-- token in the same D1 batch as the reversal insert.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_reversal_operation_commit
BEFORE UPDATE OF status ON beneficiary_reversal_operations
WHEN NEW.status = 'committed'
BEGIN
  SELECT CASE
    WHEN OLD.status <> 'pending'
      OR NEW.committed_at IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM beneficiary_ledger_entries e
        WHERE e.entry_kind = 'reversal'
          AND e.reverses_entry_id = NEW.original_entry_id
          AND e.id = NEW.reversal_entry_id
          AND e.idempotency_key = NEW.idempotency_key
          AND e.amount_units = NEW.amount_units
      )
      THEN RAISE(ABORT, 'operation can commit only after its matching reversal row exists')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_beneficiary_reversal_guard_no_delete
BEFORE DELETE ON beneficiary_reversal_guards
BEGIN
  SELECT RAISE(ABORT, 'reversal guard rows are immutable; reconcile through an approved maintenance procedure');
END;

CREATE TRIGGER IF NOT EXISTS trg_beneficiary_reversal_operation_no_delete
BEFORE DELETE ON beneficiary_reversal_operations
BEGIN
  SELECT RAISE(ABORT, 'reversal operation audit rows are immutable');
END;
