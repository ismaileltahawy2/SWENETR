import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

let db: Database;

const schema = `
  PRAGMA foreign_keys = ON;
  PRAGMA recursive_triggers = ON;

  CREATE TABLE reserve_sources (
    id TEXT PRIMARY KEY,
    bucket_key TEXT NOT NULL CHECK (bucket_key = 'referral'),
    amount_minor INTEGER NOT NULL CHECK (
      typeof(amount_minor) = 'integer'
      AND amount_minor > 0
      AND amount_minor <= 9007199254740991
    ),
    consumed_minor INTEGER NOT NULL DEFAULT 0 CHECK (
      typeof(consumed_minor) = 'integer' AND consumed_minor >= 0
    ),
    pending_minor INTEGER NOT NULL DEFAULT 0 CHECK (
      typeof(pending_minor) = 'integer' AND pending_minor >= 0
    ),
    currency TEXT NOT NULL CHECK (length(currency) = 3),
    source_minor_digits INTEGER NOT NULL CHECK (source_minor_digits BETWEEN 0 AND 4),
    currency_definition_version TEXT NOT NULL CHECK (length(trim(currency_definition_version)) > 0),
    status TEXT NOT NULL CHECK (status IN ('reserved', 'released', 'reversed')),
    CHECK (consumed_minor <= amount_minor AND pending_minor <= consumed_minor)
  );

  CREATE TABLE reserve_partial_reversals (
    id TEXT PRIMARY KEY,
    reserve_id TEXT NOT NULL REFERENCES reserve_sources(id),
    amount_minor INTEGER NOT NULL CHECK (
      typeof(amount_minor) = 'integer'
      AND amount_minor > 0
      AND amount_minor <= 9007199254740991
    ),
    currency TEXT NOT NULL,
    source_minor_digits INTEGER NOT NULL,
    currency_definition_version TEXT NOT NULL,
    idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) > 0),
    UNIQUE (reserve_id, idempotency_key)
  );

  CREATE TRIGGER reserve_partial_reversal_source_context
  BEFORE INSERT ON reserve_partial_reversals
  WHEN NOT EXISTS (
    SELECT 1 FROM reserve_sources source
    WHERE source.id = NEW.reserve_id
      AND source.status = 'reserved'
      AND source.currency = NEW.currency
      AND source.source_minor_digits = NEW.source_minor_digits
      AND source.currency_definition_version = NEW.currency_definition_version
  )
  BEGIN
    SELECT RAISE(ABORT, 'reserve reversal source context or state mismatch');
  END;

  CREATE TRIGGER reserve_partial_reversal_source_cap
  BEFORE INSERT ON reserve_partial_reversals
  WHEN NOT EXISTS (
    SELECT 1 FROM reserve_partial_reversals prior
    WHERE prior.reserve_id = NEW.reserve_id
      AND prior.idempotency_key = NEW.idempotency_key
  )
  AND COALESCE((
    SELECT SUM(prior.amount_minor)
    FROM reserve_partial_reversals prior
    WHERE prior.reserve_id = NEW.reserve_id
  ), 0) + NEW.amount_minor > (
    SELECT source.amount_minor - source.consumed_minor
    FROM reserve_sources source
    WHERE source.id = NEW.reserve_id
  )
  BEGIN
    SELECT RAISE(ABORT, 'cumulative reserve partial reversals exceed source amount');
  END;

  CREATE TRIGGER reserve_partial_reversal_key_payload_conflict
  BEFORE INSERT ON reserve_partial_reversals
  WHEN EXISTS (
    SELECT 1 FROM reserve_partial_reversals prior
    WHERE prior.reserve_id = NEW.reserve_id
      AND prior.idempotency_key = NEW.idempotency_key
      AND (
        prior.amount_minor <> NEW.amount_minor
        OR prior.currency <> NEW.currency
        OR prior.source_minor_digits <> NEW.source_minor_digits
        OR prior.currency_definition_version <> NEW.currency_definition_version
      )
  )
  BEGIN
    SELECT RAISE(ABORT, 'reserve reversal idempotency payload conflict');
  END;

  CREATE TRIGGER reserve_partial_reversal_immutable_update
  BEFORE UPDATE ON reserve_partial_reversals
  BEGIN
    SELECT RAISE(ABORT, 'reserve partial reversal facts are immutable');
  END;

  CREATE TRIGGER reserve_partial_reversal_immutable_delete
  BEFORE DELETE ON reserve_partial_reversals
  BEGIN
    SELECT RAISE(ABORT, 'reserve partial reversal facts cannot be deleted');
  END;

  CREATE TRIGGER reserve_source_financial_facts_immutable
  BEFORE UPDATE OF amount_minor, consumed_minor, pending_minor, currency,
    source_minor_digits, currency_definition_version
  ON reserve_sources
  BEGIN
    SELECT RAISE(ABORT, 'reserve source financial facts are immutable');
  END;
`;

function seedReserve(
  id = "reserve-1",
  amountMinor = 1000,
  context: { currency?: string; minorDigits?: number; definitionVersion?: string; status?: string; consumedMinor?: number; pendingMinor?: number } = {},
) {
  db.query(`
    INSERT INTO reserve_sources (
      id, bucket_key, amount_minor, consumed_minor, pending_minor, currency, source_minor_digits,
      currency_definition_version, status
    ) VALUES (?, 'referral', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    amountMinor,
    context.consumedMinor ?? 0,
    context.pendingMinor ?? 0,
    context.currency ?? "EGP",
    context.minorDigits ?? 2,
    context.definitionVersion ?? "egp-v1",
    context.status ?? "reserved",
  );
}

function insertReversal(
  id: string,
  reserveId = "reserve-1",
  amountMinor = 1,
  idempotencyKey = id,
  context: { currency?: string; minorDigits?: number; definitionVersion?: string } = {},
) {
  return db.query(`
    INSERT INTO reserve_partial_reversals (
      id, reserve_id, amount_minor, currency, source_minor_digits,
      currency_definition_version, idempotency_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    reserveId,
    amountMinor,
    context.currency ?? "EGP",
    context.minorDigits ?? 2,
    context.definitionVersion ?? "egp-v1",
    idempotencyKey,
  );
}

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(schema);
  seedReserve();
});

afterEach(() => db.close());

describe("disposable minor-unit reserve partial-reversal SQL prototype", () => {
  test("accepts exact cumulative compensation while leaving the source status unchanged", () => {
    insertReversal("reserve-reversal-a", "reserve-1", 600);
    insertReversal("reserve-reversal-b", "reserve-1", 400);

    expect(db.query(
      "SELECT COUNT(*) AS count, SUM(amount_minor) AS total FROM reserve_partial_reversals WHERE reserve_id='reserve-1'",
    ).get()).toEqual({ count: 2, total: 1000 });
    expect(db.query("SELECT status FROM reserve_sources WHERE id='reserve-1'").get())
      .toEqual({ status: "reserved" });
  });

  test("rejects a distinct-key over-cap append without changing persisted facts", () => {
    insertReversal("reserve-reversal-a", "reserve-1", 600);
    insertReversal("reserve-reversal-b", "reserve-1", 400);

    expect(() => insertReversal("reserve-reversal-over", "reserve-1", 1))
      .toThrow(/exceed source amount/);
    expect(db.query(
      "SELECT COUNT(*) AS count, SUM(amount_minor) AS total FROM reserve_partial_reversals WHERE reserve_id='reserve-1'",
    ).get()).toEqual({ count: 2, total: 1000 });
  });

  test("keeps cumulative caps and idempotency namespaces isolated per reserve source", () => {
    seedReserve("reserve-2", 50);
    insertReversal("reserve-one-row", "reserve-1", 900, "shared-key");
    insertReversal("reserve-two-row", "reserve-2", 50, "shared-key");

    expect(() => insertReversal("reserve-two-over", "reserve-2", 1, "reserve-two-over-key"))
      .toThrow(/exceed source amount/);
    expect(db.query(
      "SELECT reserve_id, amount_minor FROM reserve_partial_reversals ORDER BY reserve_id",
    ).all()).toEqual([
      { reserve_id: "reserve-1", amount_minor: 900 },
      { reserve_id: "reserve-2", amount_minor: 50 },
    ]);
  });

  test("caps reversal against gross minus all reclassifications, including pending rows", () => {
    seedReserve("partly-consumed-reserve", 1000, { consumedMinor: 500, pendingMinor: 200 });
    insertReversal("net-available-exact", "partly-consumed-reserve", 500);

    expect(() => insertReversal("net-available-over", "partly-consumed-reserve", 1))
      .toThrow(/exceed source amount/);
    expect(db.query(
      "SELECT amount_minor, consumed_minor, pending_minor FROM reserve_sources WHERE id='partly-consumed-reserve'",
    ).get()).toEqual({ amount_minor: 1000, consumed_minor: 500, pending_minor: 200 });
    expect(db.query(
      "SELECT SUM(amount_minor) AS reversed FROM reserve_partial_reversals WHERE reserve_id='partly-consumed-reserve'",
    ).get()).toEqual({ reversed: 500 });
  });

  test("rejects any reversal against a fully reclassified reserve, including fully pending rows", () => {
    seedReserve("fully-consumed-reserve", 1000, { consumedMinor: 1000 });
    seedReserve("fully-pending-reserve", 1000, { consumedMinor: 1000, pendingMinor: 1000 });

    expect(() => insertReversal("consumed-attempt", "fully-consumed-reserve", 1))
      .toThrow(/exceed source amount/);
    expect(() => insertReversal("pending-attempt", "fully-pending-reserve", 1))
      .toThrow(/exceed source amount/);
    expect(db.query("SELECT COUNT(*) AS count FROM reserve_partial_reversals").get())
      .toEqual({ count: 0 });
  });

  test("rejects reclassification totals above gross or pending amounts above total reclassification", () => {
    expect(() => seedReserve("over-consumed-reserve", 100, { consumedMinor: 101 }))
      .toThrow();
    expect(() => seedReserve("pending-over-total", 100, { consumedMinor: 20, pendingMinor: 21 }))
      .toThrow();
  });

  test("keeps the synthetic source gross and consumption snapshot immutable", () => {
    expect(() => db.query(
      "UPDATE reserve_sources SET consumed_minor = 1 WHERE id='reserve-1'",
    ).run()).toThrow(/financial facts are immutable/);
    expect(() => db.query(
      "UPDATE reserve_sources SET pending_minor = 1 WHERE id='reserve-1'",
    ).run()).toThrow(/financial facts are immutable/);
    expect(db.query(
      "SELECT amount_minor, consumed_minor, pending_minor FROM reserve_sources WHERE id='reserve-1'",
    ).get()).toEqual({ amount_minor: 1000, consumed_minor: 0, pending_minor: 0 });
  });

  test("same-key exact payload does not append twice; changed payload is a conflict", () => {
    insertReversal("reserve-reversal-original", "reserve-1", 700, "stable-key");

    expect(() => insertReversal("reserve-reversal-replay", "reserve-1", 700, "stable-key"))
      .toThrow();
    expect(() => insertReversal("reserve-reversal-changed", "reserve-1", 699, "stable-key"))
      .toThrow(/payload conflict/);
    expect(db.query(
      "SELECT id, amount_minor FROM reserve_partial_reversals WHERE reserve_id='reserve-1' AND idempotency_key='stable-key'",
    ).get()).toEqual({ id: "reserve-reversal-original", amount_minor: 700 });
    expect(db.query("SELECT COUNT(*) AS count FROM reserve_partial_reversals").get())
      .toEqual({ count: 1 });
  });

  test("rejects source currency, precision, version and non-reserved-state mismatches", () => {
    expect(() => insertReversal("wrong-currency", "reserve-1", 1, "wrong-currency", { currency: "USD" }))
      .toThrow(/context or state mismatch/);
    expect(() => insertReversal("wrong-precision", "reserve-1", 1, "wrong-precision", { minorDigits: 0 }))
      .toThrow(/context or state mismatch/);
    expect(() => insertReversal("wrong-version", "reserve-1", 1, "wrong-version", { definitionVersion: "egp-v2" }))
      .toThrow(/context or state mismatch/);

    seedReserve("released-reserve", 100, { status: "released" });
    expect(() => insertReversal("released-source-attempt", "released-reserve", 1))
      .toThrow(/context or state mismatch/);
    expect(db.query("SELECT COUNT(*) AS count FROM reserve_partial_reversals").get())
      .toEqual({ count: 0 });
  });

  test("rejects fractional and unsafe minor-unit source or reversal amounts", () => {
    expect(() => seedReserve("fractional-source", 1.5)).toThrow();
    expect(() => seedReserve("unsafe-source", Number.MAX_SAFE_INTEGER + 1)).toThrow();
    expect(() => insertReversal("fractional-reversal", "reserve-1", 1.5)).toThrow();
    expect(() => insertReversal("unsafe-reversal", "reserve-1", Number.MAX_SAFE_INTEGER + 1)).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM reserve_partial_reversals").get())
      .toEqual({ count: 0 });
  });

  test("INSERT OR REPLACE cannot erase a source-key row or a primary-key row", () => {
    insertReversal("replace-original", "reserve-1", 10, "replace-key");

    expect(() => db.query(`
      INSERT OR REPLACE INTO reserve_partial_reversals (
        id, reserve_id, amount_minor, currency, source_minor_digits,
        currency_definition_version, idempotency_key
      ) VALUES ('replace-new-id', 'reserve-1', 10, 'EGP', 2, 'egp-v1', 'replace-key')
    `).run()).toThrow(/cannot be deleted/);

    expect(() => db.query(`
      INSERT OR REPLACE INTO reserve_partial_reversals (
        id, reserve_id, amount_minor, currency, source_minor_digits,
        currency_definition_version, idempotency_key
      ) VALUES ('replace-original', 'reserve-1', 10, 'EGP', 2, 'egp-v1', 'different-key')
    `).run()).toThrow(/cannot be deleted/);

    expect(db.query(
      "SELECT id, amount_minor, idempotency_key FROM reserve_partial_reversals",
    ).get()).toEqual({
      id: "replace-original",
      amount_minor: 10,
      idempotency_key: "replace-key",
    });
  });

  test("rolls back an appended reversal when a later audit step fails", () => {
    const appendThenFail = db.transaction(() => {
      insertReversal("rollback-reserve-row", "reserve-1", 25);
      throw new Error("simulated later audit failure");
    });

    expect(() => appendThenFail()).toThrow(/simulated later audit failure/);
    expect(db.query("SELECT COUNT(*) AS count FROM reserve_partial_reversals").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT status FROM reserve_sources WHERE id='reserve-1'").get())
      .toEqual({ status: "reserved" });
  });
});
