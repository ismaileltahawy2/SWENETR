import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

let db: Database;

const schema = `
  PRAGMA foreign_keys = ON;
  PRAGMA recursive_triggers = ON;

  CREATE TABLE reversal_sources (
    id TEXT PRIMARY KEY,
    amount_tahawy TEXT NOT NULL CHECK (
      length(amount_tahawy) > 0
      AND amount_tahawy NOT GLOB '*[^0-9]*'
      AND substr(amount_tahawy, 1, 1) GLOB '[1-9]'
    ),
    currency TEXT NOT NULL CHECK (
      length(currency) = 3 AND currency GLOB '[A-Z][A-Z][A-Z]'
    ),
    source_minor_digits INTEGER NOT NULL CHECK (source_minor_digits BETWEEN 0 AND 4),
    currency_definition_version TEXT NOT NULL CHECK (
      length(trim(currency_definition_version)) > 0
    ),
    status TEXT NOT NULL
  );

  CREATE TABLE source_partial_reversals (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES reversal_sources(id),
    amount_tahawy TEXT NOT NULL,
    currency TEXT NOT NULL,
    source_minor_digits INTEGER NOT NULL,
    currency_definition_version TEXT NOT NULL,
    idempotency_key TEXT NOT NULL CHECK (
      length(idempotency_key) BETWEEN 1 AND 200
      AND length(trim(idempotency_key, char(9)||char(10)||char(11)||char(12)||char(13)||' ')) > 0
      AND idempotency_key = trim(idempotency_key, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    ),
    UNIQUE(source_id, idempotency_key)
  );

  -- Minimal model of the existing legacy claim/full-reversal contract.
  -- Partial reversal rows intentionally do not satisfy this terminal-state guard.
  CREATE TABLE legacy_claims (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES reversal_sources(id),
    amount_tahawy TEXT NOT NULL
  );

  CREATE TABLE legacy_full_reversals (
    id TEXT PRIMARY KEY,
    claim_id TEXT NOT NULL UNIQUE REFERENCES legacy_claims(id),
    amount_tahawy TEXT NOT NULL
  );

  CREATE TRIGGER trg_partial_reversal_rejects_legacy_full_mixing
  BEFORE INSERT ON source_partial_reversals
  WHEN EXISTS (
    SELECT 1
    FROM legacy_claims claim
    JOIN legacy_full_reversals reversal ON reversal.claim_id = claim.id
    WHERE claim.source_id = NEW.source_id
  )
  BEGIN
    SELECT RAISE(ABORT, 'legacy full and partial reversal evidence cannot be mixed');
  END;

  CREATE TRIGGER trg_legacy_full_reversal_rejects_partial_mixing
  BEFORE INSERT ON legacy_full_reversals
  WHEN EXISTS (
    SELECT 1
    FROM legacy_claims claim
    JOIN source_partial_reversals partial ON partial.source_id = claim.source_id
    WHERE claim.id = NEW.claim_id
  )
  BEGIN
    SELECT RAISE(ABORT, 'legacy full and partial reversal evidence cannot be mixed');
  END;

  CREATE TRIGGER trg_reversal_source_financial_facts_immutable
  BEFORE UPDATE OF amount_tahawy, currency, source_minor_digits, currency_definition_version
  ON reversal_sources
  BEGIN
    SELECT RAISE(ABORT, 'source financial facts are immutable');
  END;

  CREATE TRIGGER trg_source_terminal_requires_legacy_full_compensation
  BEFORE UPDATE OF status ON reversal_sources
  WHEN NEW.status = 'reversed'
    AND OLD.status <> NEW.status
    AND EXISTS (
      SELECT 1 FROM legacy_claims claim
      WHERE claim.source_id = OLD.id
        AND NOT EXISTS (
          SELECT 1 FROM legacy_full_reversals reversal
          WHERE reversal.claim_id = claim.id
            AND reversal.amount_tahawy = claim.amount_tahawy
        )
    )
  BEGIN
    SELECT RAISE(ABORT, 'legacy TAHAWY claim requires its exact full compensation');
  END;

  CREATE TRIGGER trg_partial_reversal_source_context
  BEFORE INSERT ON source_partial_reversals
  WHEN
    (
      NOT EXISTS (
        SELECT 1
        FROM reversal_sources source
        WHERE source.id = NEW.source_id
          AND source.currency = NEW.currency
          AND source.source_minor_digits = NEW.source_minor_digits
          AND source.currency_definition_version = NEW.currency_definition_version
          AND source.status = 'held'
      )
      AND NOT EXISTS (
        SELECT 1
        FROM source_partial_reversals prior
        WHERE prior.source_id = NEW.source_id
          AND prior.idempotency_key = NEW.idempotency_key
      )
    )
    OR typeof(NEW.amount_tahawy) <> 'text'
    OR length(NEW.amount_tahawy) = 0
    OR NEW.amount_tahawy GLOB '*[^0-9]*'
    OR substr(NEW.amount_tahawy, 1, 1) NOT GLOB '[1-9]'
  BEGIN
    SELECT RAISE(ABORT, 'invalid source context or non-canonical positive TAHAWY integer');
  END;

  CREATE TRIGGER trg_partial_reversal_source_cap
  BEFORE INSERT ON source_partial_reversals
  WHEN EXISTS (
    SELECT 1
    FROM reversal_sources source
    WHERE source.id = NEW.source_id
      AND NOT EXISTS (
        SELECT 1
        FROM source_partial_reversals prior
        WHERE prior.source_id = NEW.source_id
          AND prior.idempotency_key = NEW.idempotency_key
      )
      AND (
        WITH RECURSIVE
        items AS (
          SELECT row_number() OVER (ORDER BY reversal_id) AS rn, amount
          FROM (
            SELECT id AS reversal_id, amount_tahawy AS amount
            FROM source_partial_reversals
            WHERE source_id = NEW.source_id
            UNION ALL
            SELECT NEW.id, NEW.amount_tahawy
          )
        ),
        sum_state(rn, digit_pos, sum_text, carry, partial_text) AS (
          SELECT 1, 1, '0', 0, ''
          WHERE EXISTS (SELECT 1 FROM items)
          UNION ALL
          SELECT
            CASE
              WHEN state.digit_pos > max(length(state.sum_text), length(item.amount))
                AND state.carry = 0
              THEN state.rn + 1 ELSE state.rn
            END,
            CASE
              WHEN state.digit_pos > max(length(state.sum_text), length(item.amount))
                AND state.carry = 0
              THEN 1 ELSE state.digit_pos + 1
            END,
            CASE
              WHEN state.digit_pos > max(length(state.sum_text), length(item.amount))
                AND state.carry = 0
              THEN state.partial_text ELSE state.sum_text
            END,
            CASE
              WHEN state.digit_pos > max(length(state.sum_text), length(item.amount))
                AND state.carry = 0
              THEN 0
              ELSE (
                CAST(COALESCE(NULLIF(substr(state.sum_text, length(state.sum_text) - state.digit_pos + 1, 1), ''), '0') AS INTEGER)
                + CAST(COALESCE(NULLIF(substr(item.amount, length(item.amount) - state.digit_pos + 1, 1), ''), '0') AS INTEGER)
                + state.carry
              ) / 10
            END,
            CASE
              WHEN state.digit_pos > max(length(state.sum_text), length(item.amount))
                AND state.carry = 0
              THEN ''
              ELSE CAST((
                CAST(COALESCE(NULLIF(substr(state.sum_text, length(state.sum_text) - state.digit_pos + 1, 1), ''), '0') AS INTEGER)
                + CAST(COALESCE(NULLIF(substr(item.amount, length(item.amount) - state.digit_pos + 1, 1), ''), '0') AS INTEGER)
                + state.carry
              ) % 10 AS TEXT) || state.partial_text
            END
          FROM sum_state state
          JOIN items item ON item.rn = state.rn
        )
        SELECT 1
        FROM sum_state
        WHERE rn = (SELECT count(*) + 1 FROM items)
          AND digit_pos = 1
          AND carry = 0
          AND partial_text = ''
          AND (
            length(sum_text) > length(source.amount_tahawy)
            OR (
              length(sum_text) = length(source.amount_tahawy)
              AND sum_text > source.amount_tahawy
            )
          )
      )
  )
  BEGIN
    SELECT RAISE(ABORT, 'cumulative source partial reversals exceed original TAHAWY amount');
  END;

  CREATE TRIGGER trg_partial_reversal_idempotency_conflict
  BEFORE INSERT ON source_partial_reversals
  WHEN EXISTS (
    SELECT 1
    FROM source_partial_reversals prior
    WHERE prior.source_id = NEW.source_id
      AND prior.idempotency_key = NEW.idempotency_key
      AND (
        prior.amount_tahawy <> NEW.amount_tahawy
        OR prior.currency <> NEW.currency
        OR prior.source_minor_digits <> NEW.source_minor_digits
        OR prior.currency_definition_version <> NEW.currency_definition_version
      )
  )
  BEGIN
    SELECT RAISE(ABORT, 'partial reversal idempotency key payload conflict');
  END;

  CREATE TRIGGER trg_partial_reversal_immutable_update
  BEFORE UPDATE ON source_partial_reversals
  BEGIN
    SELECT RAISE(ABORT, 'partial reversal facts are immutable');
  END;

  CREATE TRIGGER trg_partial_reversal_immutable_delete
  BEFORE DELETE ON source_partial_reversals
  BEGIN
    SELECT RAISE(ABORT, 'partial reversal facts cannot be deleted');
  END;
`;

function seedSource(amount = "1000", id = "source-1") {
  db.query(`
    INSERT INTO reversal_sources (
      id, amount_tahawy, currency, source_minor_digits,
      currency_definition_version, status
    ) VALUES (?, ?, 'EGP', 2, 'egp-v1', 'held')
  `).run(id, amount);
}

function insertReversal(
  id: string,
  amount: string,
  idempotencyKey = id,
  context: {
    sourceId?: string;
    currency?: string;
    sourceMinorDigits?: number;
    currencyDefinitionVersion?: string;
  } = {},
  ignoreConflict = false,
) {
  const verb = ignoreConflict ? "INSERT OR IGNORE" : "INSERT";
  return db.query(`
    ${verb} INTO source_partial_reversals (
      id, source_id, amount_tahawy, currency, source_minor_digits,
      currency_definition_version, idempotency_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    context.sourceId ?? "source-1",
    amount,
    context.currency ?? "EGP",
    context.sourceMinorDigits ?? 2,
    context.currencyDefinitionVersion ?? "egp-v1",
    idempotencyKey,
  );
}

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(schema);
  seedSource();
});

afterEach(() => db.close());

describe("isolated TAHAWY source-scoped partial reversal SQL prototype", () => {
  test("accepts one partial reversal below the exact source amount", () => {
    insertReversal("reversal-1", "250");
    expect(db.query("SELECT amount_tahawy FROM source_partial_reversals").get())
      .toEqual({ amount_tahawy: "250" });
    expect(db.query("SELECT status FROM reversal_sources WHERE id = 'source-1'").get())
      .toEqual({ status: "held" });
  });

  test("accepts multiple partial reversals that sum exactly to the source amount without changing source state", () => {
    insertReversal("reversal-1", "600");
    insertReversal("reversal-2", "400");
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 2 });
    expect(db.query("SELECT status FROM reversal_sources WHERE id = 'source-1'").get())
      .toEqual({ status: "held" });
  });

  test("rejects a cumulative reversal that exceeds the source by one TAHAWY unit", () => {
    insertReversal("reversal-1", "600");
    insertReversal("reversal-2", "400");
    expect(() => insertReversal("reversal-3", "1"))
      .toThrow(/exceed original TAHAWY amount/);
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 2 });
  });

  test("compares values exactly beyond JavaScript safe integers", () => {
    db.close();
    db = new Database(":memory:");
    db.exec(schema);
    seedSource("900719925474099312345");
    insertReversal("reversal-large-1", "900719925474099312344");
    expect(() => insertReversal("reversal-large-2", "2"))
      .toThrow(/exceed original TAHAWY amount/);
  });

  test("rejects malformed and non-canonical TAHAWY integer strings", () => {
    for (const [index, amount] of ["0", "00", "010", "+1", "-1", "1.0", "1e2", " 1", "1x"].entries()) {
      expect(() => insertReversal(`malformed-${index}`, amount)).toThrow();
    }
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 0 });
  });

  test("rejects a source currency, precision, or definition-version mismatch", () => {
    expect(() => insertReversal("wrong-currency", "1", "k1", { currency: "USD" }))
      .toThrow(/source context/);
    expect(() => insertReversal("wrong-precision", "1", "k2", { sourceMinorDigits: 3 }))
      .toThrow(/source context/);
    expect(() => insertReversal("wrong-version", "1", "k3", { currencyDefinitionVersion: "egp-v2" }))
      .toThrow(/source context/);
  });

  test("rejects unknown sources and non-held source states", () => {
    expect(() => insertReversal("unknown-source", "1", "k1", { sourceId: "missing" }))
      .toThrow(/source context/);
    db.query("UPDATE reversal_sources SET status = 'reversed' WHERE id = 'source-1'").run();
    expect(() => insertReversal("terminal-source", "1"))
      .toThrow(/source context/);
  });

  test("rejects blank, ASCII-whitespace-only, padded, or oversized idempotency keys", () => {
    expect(() => insertReversal("blank-key", "1", "")).toThrow();
    expect(() => insertReversal("spaces-key", "1", "   ")).toThrow();
    expect(() => insertReversal("tabs-key", "1", "\t\t")).toThrow();
    expect(() => insertReversal("newline-key", "1", "\n")).toThrow();
    expect(() => insertReversal("padded-key", "1", " padded-key ")).toThrow();
    expect(() => insertReversal("oversized-key", "1", "k".repeat(201))).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 0 });
  });

  test("same-source same-key identical replay creates no duplicate row", () => {
    insertReversal("reversal-idempotent", "25", "stable-key");
    insertReversal("replay-with-new-row-id", "25", "stable-key", {}, true);
    expect(db.query("SELECT id, COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ id: "reversal-idempotent", count: 1 });
  });

  test("changed-payload replay reports a key conflict even when the source cap is fully consumed", () => {
    insertReversal("full-cap-original-conflict", "1000", "full-cap-conflict-key");
    expect(() => insertReversal(
      "full-cap-conflict-replay",
      "1000",
      "full-cap-conflict-key",
      { currency: "USD" },
    )).toThrow(/idempotency key payload conflict/);
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 1 });
  });

  test("exact replay remains idempotent after the source reaches a terminal state", () => {
    insertReversal("terminal-replay-original", "1000", "terminal-replay-key");
    db.query("UPDATE reversal_sources SET status = 'reversed' WHERE id = 'source-1'").run();
    insertReversal("terminal-replay-retry", "1000", "terminal-replay-key", {}, true);
    expect(() => insertReversal(
      "terminal-replay-conflict",
      "1000",
      "terminal-replay-key",
      { currency: "USD" },
    )).toThrow(/idempotency key payload conflict/);
    expect(db.query(
      "SELECT id, amount_tahawy FROM source_partial_reversals WHERE source_id='source-1' AND idempotency_key='terminal-replay-key'",
    ).get()).toEqual({ id: "terminal-replay-original", amount_tahawy: "1000" });
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 1 });
  });

  test("exact replay remains idempotent when the original source cap is fully consumed", () => {
    insertReversal("full-cap-original", "1000", "full-cap-key");
    insertReversal("full-cap-replay", "1000", "full-cap-key", {}, true);
    expect(db.query(
      "SELECT id, amount_tahawy FROM source_partial_reversals WHERE source_id='source-1' AND idempotency_key='full-cap-key'",
    ).get()).toEqual({ id: "full-cap-original", amount_tahawy: "1000" });
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 1 });
  });

  test("same-source same-key changed payload conflicts", () => {
    insertReversal("reversal-idempotent", "25", "stable-key");
    expect(() => insertReversal("different-row-id", "26", "stable-key"))
      .toThrow(/payload conflict/);
  });

  test("same-source idempotency key rejects every changed provenance field", () => {
    insertReversal("provenance-key-original", "25", "stable-provenance-key");

    const conflictingPayloads = [
      { currency: "USD" },
      { sourceMinorDigits: 3 },
      { currencyDefinitionVersion: "egp-v2" },
    ] as const;

    for (const [index, context] of conflictingPayloads.entries()) {
      expect(() => insertReversal(
        `provenance-key-conflict-${index}`,
        "25",
        "stable-provenance-key",
        context,
      )).toThrow(/idempotency key payload conflict/);
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM source_partial_reversals WHERE source_id='source-1' AND idempotency_key='stable-provenance-key'",
    ).get()).toEqual({ count: 1 });
  });

  test("the same idempotency key is independently scoped to a different source", () => {
    seedSource("500", "source-2");
    insertReversal("source-one-key", "25", "shared-key");
    insertReversal("source-two-key", "40", "shared-key", { sourceId: "source-2" });

    expect(db.query(
      "SELECT source_id, amount_tahawy FROM source_partial_reversals WHERE idempotency_key='shared-key' ORDER BY source_id",
    ).all()).toEqual([
      { source_id: "source-1", amount_tahawy: "25" },
      { source_id: "source-2", amount_tahawy: "40" },
    ]);
  });

  test("direct SQL writes remain subject to source, context, format, and cumulative-cap guards", () => {
    expect(() => db.query(`
      INSERT INTO source_partial_reversals (
        id, source_id, amount_tahawy, currency, source_minor_digits,
        currency_definition_version, idempotency_key
      ) VALUES ('direct-sql', 'source-1', '1001', 'EGP', 2, 'egp-v1', 'direct-key')
    `).run()).toThrow(/exceed original TAHAWY amount/);
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 0 });
  });

  test("source financial provenance cannot be rewritten after creation", () => {
    expect(() => db.query("UPDATE reversal_sources SET amount_tahawy = '2000' WHERE id = 'source-1'").run())
      .toThrow(/source financial facts are immutable/);
    expect(() => db.query("UPDATE reversal_sources SET currency_definition_version = 'egp-v2' WHERE id = 'source-1'").run())
      .toThrow(/source financial facts are immutable/);
  });

  test("source amount and precision provenance must be canonical at creation", () => {
    expect(() => seedSource("0100", "leading-zero-source")).toThrow();
    expect(() => seedSource("0", "zero-source")).toThrow();
  });

  test("rejects update and delete of an appended reversal fact", () => {
    insertReversal("immutable", "10");
    expect(() => db.query("UPDATE source_partial_reversals SET amount_tahawy = '9' WHERE id = 'immutable'").run())
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM source_partial_reversals WHERE id = 'immutable'").run())
      .toThrow(/cannot be deleted/);
  });

  test("INSERT OR REPLACE cannot bypass append-only protection on the source/key unique constraint", () => {
    insertReversal("replace-original", "10", "replace-stable-key");

    expect(() => db.query(`
      INSERT OR REPLACE INTO source_partial_reversals (
        id, source_id, amount_tahawy, currency, source_minor_digits,
        currency_definition_version, idempotency_key
      ) VALUES ('replace-new-id', 'source-1', '10', 'EGP', 2, 'egp-v1', 'replace-stable-key')
    `).run()).toThrow(/cannot be deleted/);

    expect(db.query(
      "SELECT id, amount_tahawy FROM source_partial_reversals WHERE source_id='source-1' AND idempotency_key='replace-stable-key'",
    ).get()).toEqual({ id: "replace-original", amount_tahawy: "10" });
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 1 });
  });

  test("keeps cumulative caps isolated per source entitlement", () => {
    seedSource("50", "source-2");
    insertReversal("source-1-a", "900");
    insertReversal("source-2-a", "50", "source-2-key", { sourceId: "source-2" });
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 2 });
    expect(() => insertReversal("source-2-over", "1", "source-2-over-key", { sourceId: "source-2" }))
      .toThrow(/exceed original TAHAWY amount/);
  });

  test("rolls back an appended reversal when a later transaction step fails", () => {
    const appendThenFail = db.transaction(() => {
      insertReversal("rollback-row", "10");
      throw new Error("simulated audit/readback failure");
    });
    expect(() => appendThenFail()).toThrow(/simulated audit\/readback failure/);
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 0 });
  });

  test("partial reversals do not satisfy the legacy full-reversal terminal-state guard", () => {
    db.query("INSERT INTO legacy_claims (id, source_id, amount_tahawy) VALUES ('legacy-claim', 'source-1', '1000')").run();
    insertReversal("partial-a", "600");
    insertReversal("partial-b", "400");
    expect(() => db.query("UPDATE reversal_sources SET status = 'reversed' WHERE id = 'source-1'").run())
      .toThrow(/legacy TAHAWY claim requires its exact full compensation/);
    expect(db.query("SELECT status FROM reversal_sources WHERE id = 'source-1'").get())
      .toEqual({ status: "held" });
  });

  test("rejects a partial reversal when the source already has legacy full-reversal evidence", () => {
    db.query("INSERT INTO legacy_claims (id, source_id, amount_tahawy) VALUES ('legacy-claim', 'source-1', '1000')").run();
    db.query("INSERT INTO legacy_full_reversals (id, claim_id, amount_tahawy) VALUES ('legacy-reversal', 'legacy-claim', '1000')").run();

    expect(() => insertReversal("mixed-partial", "1", "mixed-partial-key"))
      .toThrow(/cannot be mixed/);
    expect(db.query("SELECT COUNT(*) AS count FROM source_partial_reversals").get())
      .toEqual({ count: 0 });
  });

  test("rejects legacy full-reversal evidence when partial rows already exist for the source", () => {
    db.query("INSERT INTO legacy_claims (id, source_id, amount_tahawy) VALUES ('legacy-claim', 'source-1', '1000')").run();
    insertReversal("partial-before-legacy", "100", "partial-before-legacy-key");

    expect(() => db.query(
      "INSERT INTO legacy_full_reversals (id, claim_id, amount_tahawy) VALUES ('legacy-reversal', 'legacy-claim', '1000')",
    ).run()).toThrow(/cannot be mixed/);
    expect(db.query("SELECT COUNT(*) AS count FROM legacy_full_reversals").get())
      .toEqual({ count: 0 });
  });

  test("legacy full compensation remains a distinct route to terminal state", () => {
    db.query("INSERT INTO legacy_claims (id, source_id, amount_tahawy) VALUES ('legacy-claim', 'source-1', '1000')").run();
    db.query("INSERT INTO legacy_full_reversals (id, claim_id, amount_tahawy) VALUES ('legacy-reversal', 'legacy-claim', '1000')").run();
    db.query("UPDATE reversal_sources SET status = 'reversed' WHERE id = 'source-1'").run();
    expect(db.query("SELECT status FROM reversal_sources WHERE id = 'source-1'").get())
      .toEqual({ status: "reversed" });
  });
});
