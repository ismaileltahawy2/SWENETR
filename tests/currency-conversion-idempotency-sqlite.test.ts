import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createMigratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }

  db.query(`INSERT INTO exchange_rate_snapshots
    (id, source_currency, target_currency, rate_scaled, rate_scale, rate_source, effective_at, captured_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      "fx-usd-egp", "USD", "EGP", 5000000000, 100000000, "approved-test-source",
      "2026-10-24T04:00:00Z", "2026-10-24T04:01:00Z",
    );
  db.query(`INSERT INTO exchange_rate_snapshots
    (id, source_currency, target_currency, rate_scaled, rate_scale, rate_source, effective_at, captured_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      "fx-egp-egp", "EGP", "EGP", 100000000, 100000000, "approved-test-source",
      "2026-10-24T04:00:00Z", "2026-10-24T04:01:00Z",
    );
  return db;
}

function insertConversion(db: Database, overrides: Record<string, string | number> = {}) {
  const row = {
    id: "conversion-1",
    rate_snapshot_id: "fx-usd-egp",
    purpose: "reporting",
    reference_type: "order",
    reference_id: "order-1",
    source_amount_minor: 1000,
    source_currency: "USD",
    target_amount_minor: 50000,
    target_currency: "EGP",
    source_minor_digits: 2,
    target_minor_digits: 2,
    rounding_rule: "half_up",
    conversion_rule_version: "fx-minor-units-v1",
    ...overrides,
  };
  db.query(`INSERT INTO currency_conversions
    (id, rate_snapshot_id, purpose, reference_type, reference_id, source_amount_minor,
     source_currency, target_amount_minor, target_currency, source_minor_digits,
     target_minor_digits, rounding_rule, conversion_rule_version)
    VALUES ($id, $rate_snapshot_id, $purpose, $reference_type, $reference_id, $source_amount_minor,
     $source_currency, $target_amount_minor, $target_currency, $source_minor_digits,
     $target_minor_digits, $rounding_rule, $conversion_rule_version)`).run(row);
}

describe("currency conversion database idempotency", () => {
  test("rejects an exact duplicate logical conversion identity", () => {
    const db = createMigratedDatabase();
    try {
      insertConversion(db);
      expect(() => insertConversion(db, { id: "conversion-retry" })).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get()).toEqual({ count: 1 });
    } finally {
      db.close();
    }
  });

  test("rejects a conflicting retry that changes the amount under the same identity", () => {
    const db = createMigratedDatabase();
    try {
      insertConversion(db);
      expect(() => insertConversion(db, {
        id: "conversion-conflict",
        source_amount_minor: 2000,
        target_amount_minor: 100000,
      })).toThrow();
      expect(db.query("SELECT source_amount_minor, target_amount_minor FROM currency_conversions").get())
        .toEqual({ source_amount_minor: 1000, target_amount_minor: 50000 });
    } finally {
      db.close();
    }
  });

  test("rejects same-identity retries that change precision, rounding, currencies, or rule version", () => {
    const conflicts: Record<string, string | number>[] = [
      { source_minor_digits: 3 },
      { target_minor_digits: 3 },
      { rounding_rule: "half_even" },
      { conversion_rule_version: "fx-minor-units-v2" },
      { source_currency: "EUR" },
      { target_currency: "GBP" },
    ];

    for (const overrides of conflicts) {
      const db = createMigratedDatabase();
      try {
        insertConversion(db);
        expect(() => insertConversion(db, {
          id: "conversion-conflict",
          ...overrides,
        })).toThrow();
        expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
          .toEqual({ count: 1 });
        expect(db.query("SELECT source_amount_minor, target_amount_minor, source_currency, target_currency, source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version FROM currency_conversions WHERE id = 'conversion-1'").get())
          .toEqual({
            source_amount_minor: 1000,
            target_amount_minor: 50000,
            source_currency: "USD",
            target_currency: "EGP",
            source_minor_digits: 2,
            target_minor_digits: 2,
            rounding_rule: "half_up",
            conversion_rule_version: "fx-minor-units-v1",
          });
      } finally {
        db.close();
      }
    }
  });

  test("rejects surrounding whitespace in logical identity fields", () => {
    const invalidIdentities: Record<string, string | number>[] = [
      { reference_type: " order" },
      { reference_type: "order " },
      { reference_id: " order-1" },
      { reference_id: "order-1 " },
    ];

    for (const overrides of invalidIdentities) {
      const db = createMigratedDatabase();
      try {
        expect(() => insertConversion(db, overrides)).toThrow();
        expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
          .toEqual({ count: 0 });
      } finally {
        db.close();
      }
    }
  });

  test("rejects unsupported conversion rule versions at the database boundary", () => {
    const db = createMigratedDatabase();
    try {
      expect(() => insertConversion(db, {
        conversion_rule_version: "fx-v1",
      })).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get()).toEqual({ count: 0 });
    } finally {
      db.close();
    }
  });

  test("rejects conversion payloads that violate snapshot, amount, precision, or rounding constraints", () => {
    const invalidOverrides: Record<string, string | number>[] = [
      { source_currency: "EUR" },
      { target_currency: "USD" },
      { source_amount_minor: -1 },
      { target_amount_minor: -1 },
      { source_minor_digits: 5 },
      { target_minor_digits: -1 },
      { rounding_rule: "bankers" },
    ];

    for (const overrides of invalidOverrides) {
      const db = createMigratedDatabase();
      try {
        expect(() => insertConversion(db, overrides)).toThrow();
        expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
          .toEqual({ count: 0 });
      } finally {
        db.close();
      }
    }
  });

  test("rejects same-currency conversions unless the snapshot is an identity rate", () => {
    const db = createMigratedDatabase();
    try {
      expect(() => insertConversion(db, {
        rate_snapshot_id: "fx-usd-egp",
        source_currency: "EGP",
        target_currency: "EGP",
        source_amount_minor: 1000,
        target_amount_minor: 1000,
      })).toThrow();

      insertConversion(db, {
        rate_snapshot_id: "fx-egp-egp",
        source_currency: "EGP",
        target_currency: "EGP",
        source_amount_minor: 1000,
        target_amount_minor: 1000,
      });
      expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get()).toEqual({ count: 1 });
    } finally {
      db.close();
    }
  });

  test("FX and gold conversion records cannot be updated or deleted", () => {
    const db = createMigratedDatabase();
    try {
      insertConversion(db);
      expect(() => db.query("UPDATE currency_conversions SET target_amount_minor = 1 WHERE id = 'conversion-1'").run()).toThrow();
      expect(() => db.query("DELETE FROM currency_conversions WHERE id = 'conversion-1'").run()).toThrow();

      const insertGoldSnapshot = db.query(`INSERT INTO gold_reference_price_snapshots
        (id, currency, minor_digits, price_minor_per_gram_scaled, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`);
      insertGoldSnapshot.run("gold-usd-immutable", "USD", 2, 10000000000, "approved-usd",
        "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");
      insertGoldSnapshot.run("gold-egp-immutable", "EGP", 2, 500000000000, "approved-egp",
        "2026-10-24T03:00:00+03:00", "2026-10-24T03:01:00+03:00");
      db.query(`INSERT INTO gold_reference_conversions
        (id, source_price_snapshot_id, target_price_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency, rounding_rule, conversion_rule_version)
        VALUES (?, ?, ?, 'reporting', 'order', 'order-gold-immutable', 1000, 'USD', 5000, 'EGP', 'half_up', 'fx-gold-reference-v1')`).run(
          "gold-conversion-immutable", "gold-usd-immutable", "gold-egp-immutable");

      expect(() => db.query("UPDATE gold_reference_conversions SET target_amount_minor = 1 WHERE id = 'gold-conversion-immutable'").run()).toThrow();
      expect(() => db.query("DELETE FROM gold_reference_conversions WHERE id = 'gold-conversion-immutable'").run()).toThrow();
      expect(db.query("SELECT target_amount_minor FROM currency_conversions WHERE id = 'conversion-1'").get())
        .toEqual({ target_amount_minor: 50000 });
      expect(db.query("SELECT target_amount_minor FROM gold_reference_conversions WHERE id = 'gold-conversion-immutable'").get())
        .toEqual({ target_amount_minor: 5000 });
      expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get()).toEqual({ count: 1 });
      expect(db.query("SELECT COUNT(*) AS count FROM gold_reference_conversions").get()).toEqual({ count: 1 });
    } finally {
      db.close();
    }
  });

  test("exchange-rate and gold-reference snapshots cannot be updated or deleted", () => {
    const db = createMigratedDatabase();
    try {
      expect(() => db.query("UPDATE exchange_rate_snapshots SET rate_scaled = 6000000000 WHERE id = 'fx-usd-egp'").run()).toThrow();
      expect(() => db.query("DELETE FROM exchange_rate_snapshots WHERE id = 'fx-usd-egp'").run()).toThrow();

      db.query(`INSERT INTO gold_reference_price_snapshots
        (id, currency, minor_digits, price_minor_per_gram_scaled, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run("gold-immutable", "USD", 2, 10000000000,
          "approved-usd", "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");
      expect(() => db.query("UPDATE gold_reference_price_snapshots SET price_minor_per_gram_scaled = 1 WHERE id = 'gold-immutable'").run()).toThrow();
      expect(() => db.query("DELETE FROM gold_reference_price_snapshots WHERE id = 'gold-immutable'").run()).toThrow();

      expect(db.query("SELECT rate_scaled FROM exchange_rate_snapshots WHERE id = 'fx-usd-egp'").get())
        .toEqual({ rate_scaled: 5000000000 });
      expect(db.query("SELECT price_minor_per_gram_scaled FROM gold_reference_price_snapshots WHERE id = 'gold-immutable'").get())
        .toEqual({ price_minor_per_gram_scaled: 10000000000 });
    } finally {
      db.close();
    }
  });

  test("rejects gold conversion snapshots whose effective instants differ", () => {
    const db = createMigratedDatabase();
    try {
      db.query(`INSERT INTO gold_reference_price_snapshots
        (id, currency, minor_digits, price_minor_per_gram_scaled, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
          "gold-source-instant", "USD", 2, 10000000000, "approved-usd",
          "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z",
        );
      db.query(`INSERT INTO gold_reference_price_snapshots
        (id, currency, minor_digits, price_minor_per_gram_scaled, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
          "gold-target-different-instant", "EGP", 2, 500000000000, "approved-egp",
          "2026-10-24T03:01:00+03:00", "2026-10-24T03:02:00+03:00",
        );

      expect(() => db.query(`INSERT INTO gold_reference_conversions
        (id, source_price_snapshot_id, target_price_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency, rounding_rule, conversion_rule_version)
        VALUES (?, ?, ?, 'reporting', 'order', 'order-gold-mismatched-instant', 1000, 'USD', 5000, 'EGP', 'half_up', 'fx-gold-reference-v1')`).run(
          "gold-conversion-mismatched-instant", "gold-source-instant", "gold-target-different-instant",
        )).toThrow(/same effective timestamp/);
      expect(db.query("SELECT COUNT(*) AS count FROM gold_reference_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      db.close();
    }
  });

  test("rejects invalid snapshot chronology and non-identity same-currency FX rates", () => {
    const db = createMigratedDatabase();
    try {
      const insertFxSnapshot = db.query(`INSERT INTO exchange_rate_snapshots
        (id, source_currency, target_currency, rate_scaled, rate_scale, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);

      expect(() => insertFxSnapshot.run("fx-invalid-time", "EUR", "EGP", 5000000000, 100000000,
        "approved-test-source", "not-a-timestamp", "2026-10-24T04:01:00Z")).toThrow();
      expect(() => insertFxSnapshot.run("fx-captured-too-early", "EUR", "EGP", 5000000000, 100000000,
        "approved-test-source", "2026-10-24T04:02:00Z", "2026-10-24T04:01:00Z")).toThrow();
      expect(() => insertFxSnapshot.run("fx-submillisecond-effective", "EUR", "EGP", 5000000000, 100000000,
        "approved-test-source", "2026-10-24T04:02:00.1234Z", "2026-10-24T04:03:00Z"))
        .toThrow(/millisecond precision/);
      expect(() => insertFxSnapshot.run("fx-submillisecond-captured", "EUR", "EGP", 5000000000, 100000000,
        "approved-test-source", "2026-10-24T04:04:00Z", "2026-10-24T04:04:00.1234Z"))
        .toThrow(/millisecond precision/);
      expect(() => insertFxSnapshot.run("fx-invalid-identity", "EGP", "EGP", 99000000, 100000000,
        "approved-test-source", "2026-10-24T04:03:00Z", "2026-10-24T04:04:00Z")).toThrow();

      const insertGoldSnapshot = db.query(`INSERT INTO gold_reference_price_snapshots
        (id, currency, minor_digits, price_minor_per_gram_scaled, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`);
      expect(() => insertGoldSnapshot.run("gold-captured-too-early", "EUR", 2, 10000,
        "approved-gold-source", "2026-10-24T04:05:00Z", "2026-10-24T04:04:00Z")).toThrow();
      expect(() => insertGoldSnapshot.run("gold-invalid-time", "EUR", 2, 10000,
        "approved-gold-source", "not-a-timestamp", "2026-10-24T04:06:00Z")).toThrow();
      expect(() => insertGoldSnapshot.run("gold-submillisecond-effective", "EUR", 2, 10000,
        "approved-gold-source", "2026-10-24T04:07:00.1234Z", "2026-10-24T04:08:00Z")).toThrow(/millisecond precision/);
      expect(() => insertGoldSnapshot.run("gold-submillisecond-captured", "EUR", 2, 10000,
        "approved-gold-source", "2026-10-24T04:09:00Z", "2026-10-24T04:09:00.1234Z")).toThrow(/millisecond precision/);

      expect(db.query("SELECT COUNT(*) AS count FROM exchange_rate_snapshots").get()).toEqual({ count: 2 });
      expect(db.query("SELECT COUNT(*) AS count FROM gold_reference_price_snapshots").get()).toEqual({ count: 0 });
    } finally {
      db.close();
    }
  });

  test("prevents duplicate gold conversions for the same reference and snapshots", () => {
    const db = createMigratedDatabase();
    try {
      const insertGoldSnapshot = db.query(`INSERT INTO gold_reference_price_snapshots
        (id, currency, minor_digits, price_minor_per_gram_scaled, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`);
      insertGoldSnapshot.run("gold-idempotency-usd", "USD", 2, 10000000000, "approved-usd",
        "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");
      insertGoldSnapshot.run("gold-idempotency-egp", "EGP", 2, 500000000000, "approved-egp",
        "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");

      const insertGoldConversion = (id: string, amount: number) => db.query(`INSERT INTO gold_reference_conversions
        (id, source_price_snapshot_id, target_price_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency, rounding_rule, conversion_rule_version)
        VALUES (?, 'gold-idempotency-usd', 'gold-idempotency-egp', 'reporting', 'order', 'order-gold-idempotency', 1000, 'USD', ?, 'EGP', 'half_up', 'fx-gold-reference-v1')`)
        .run(id, amount);

      expect(() => insertGoldConversion("gold-idempotency-first", 5000)).not.toThrow();
      expect(() => insertGoldConversion("gold-idempotency-replay", 5000)).toThrow();
      expect(() => insertGoldConversion("gold-idempotency-conflict", 4999)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM gold_reference_conversions").get()).toEqual({ count: 1 });
    } finally {
      db.close();
    }
  });

  test("requires same-currency gold conversions to preserve amount and reference price", () => {
    const db = createMigratedDatabase();
    try {
      const insertGoldSnapshot = db.query(`INSERT INTO gold_reference_price_snapshots
        (id, currency, minor_digits, price_minor_per_gram_scaled, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`);
      insertGoldSnapshot.run("gold-egp-identity-a", "EGP", 2, 500000000000, "approved-egp-a",
        "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");
      insertGoldSnapshot.run("gold-egp-identity-b", "EGP", 2, 500000000000, "approved-egp-b",
        "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");
      insertGoldSnapshot.run("gold-egp-different-price", "EGP", 2, 600000000000, "approved-egp-c",
        "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");

      const insertGoldConversion = (id: string, targetSnapshotId: string, targetAmount: number) => db.query(`INSERT INTO gold_reference_conversions
        (id, source_price_snapshot_id, target_price_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency, rounding_rule, conversion_rule_version)
        VALUES (?, 'gold-egp-identity-a', ?, 'reporting', 'order', ?, 1000, 'EGP', ?, 'EGP', 'half_up', 'fx-gold-reference-v1')`)
        .run(id, targetSnapshotId, id, targetAmount);

      expect(() => insertGoldConversion("gold-identity-valid", "gold-egp-identity-b", 1000)).not.toThrow();
      expect(() => insertGoldConversion("gold-identity-wrong-amount", "gold-egp-identity-b", 1001)).toThrow();
      expect(() => insertGoldConversion("gold-identity-wrong-price", "gold-egp-different-price", 1000)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM gold_reference_conversions").get()).toEqual({ count: 1 });
    } finally {
      db.close();
    }
  });

  test("rejects unsupported rule versions for gold-reference conversions", () => {
    const db = createMigratedDatabase();
    try {
      db.query(`INSERT INTO gold_reference_price_snapshots
        (id, currency, minor_digits, price_minor_per_gram_scaled, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run("gold-version-usd", "USD", 2, 10000000000,
          "approved-usd", "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");
      db.query(`INSERT INTO gold_reference_price_snapshots
        (id, currency, minor_digits, price_minor_per_gram_scaled, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run("gold-version-egp", "EGP", 2, 500000000000,
          "approved-egp", "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");

      expect(() => db.query(`INSERT INTO gold_reference_conversions
        (id, source_price_snapshot_id, target_price_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency, rounding_rule, conversion_rule_version)
        VALUES (?, ?, ?, 'reporting', 'order', 'order-unsupported-version', 1000, 'USD', 5000, 'EGP', 'half_up', ?)`)
        .run("gold-conversion-unsupported-version", "gold-version-usd", "gold-version-egp", "fx-v1")).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM gold_reference_conversions").get()).toEqual({ count: 0 });
    } finally {
      db.close();
    }
  });

  test("gold-reference fallback accepts equivalent timezone offsets but rejects different instants", () => {
    const db = createMigratedDatabase();
    try {
      const insertGoldSnapshot = db.query(`INSERT INTO gold_reference_price_snapshots
        (id, currency, minor_digits, price_minor_per_gram_scaled, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`);
      insertGoldSnapshot.run("gold-usd-instant", "USD", 2, 10000000000, "approved-usd",
        "2026-10-24T00:00:00Z", "2026-10-24T00:01:00Z");
      insertGoldSnapshot.run("gold-egp-same-instant", "EGP", 2, 500000000000, "approved-egp",
        "2026-10-24T03:00:00+03:00", "2026-10-24T03:01:00+03:00");
      insertGoldSnapshot.run("gold-egp-different-instant", "EGP", 2, 500000000000, "approved-egp",
        "2026-10-24T00:02:00Z", "2026-10-24T00:03:00Z");

      const insertGoldConversion = (id: string, targetSnapshotId: string) => db.query(`INSERT INTO gold_reference_conversions
        (id, source_price_snapshot_id, target_price_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency, rounding_rule, conversion_rule_version)
        VALUES (?, ?, ?, 'reporting', 'order', ?, 1000, 'USD', 5000, 'EGP', 'half_up', 'fx-gold-reference-v1')`)
        .run(id, "gold-usd-instant", targetSnapshotId, id);

      expect(() => insertGoldConversion("gold-conversion-valid", "gold-egp-same-instant")).not.toThrow();
      expect(() => insertGoldConversion("gold-conversion-invalid", "gold-egp-different-instant")).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM gold_reference_conversions").get()).toEqual({ count: 1 });
    } finally {
      db.close();
    }
  });
});


test("0168 rejects INSERT OR REPLACE for FX snapshots and conversion records", () => {
  const db = createMigratedDatabase();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");
    insertConversion(db);
    // Isolate migration 0168's replacement guard from the independent logical
    // duplicate/replay guard installed by migration 0022.
    db.exec("DROP TRIGGER trg_currency_conversion_reject_duplicate_identity");

    expect(() => db.query(`INSERT OR REPLACE INTO exchange_rate_snapshots
      SELECT id,source_currency,target_currency,rate_scaled,rate_scale,rate_source,
        source_reference,effective_at,captured_at,created_at
      FROM exchange_rate_snapshots WHERE id='fx-usd-egp'`).run())
      .toThrow(/exchange-rate snapshot identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO currency_conversions
      SELECT 'conversion-replacement',rate_snapshot_id,purpose,reference_type,
        reference_id,source_amount_minor,source_currency,target_amount_minor,
        target_currency,source_minor_digits,target_minor_digits,rounding_rule,
        conversion_rule_version,created_at
      FROM currency_conversions WHERE id='conversion-1'`).run())
      .toThrow(/currency conversion identities cannot be replaced/);

    db.query(`INSERT INTO gold_reference_price_snapshots
      (id,currency,minor_digits,price_minor_per_gram_scaled,rate_source,effective_at,captured_at)
      VALUES ('gold-usd-replace','USD',2,10000000000,'approved-gold-source',
        '2026-10-24T00:00:00Z','2026-10-24T00:01:00Z')`).run();
    db.query(`INSERT INTO gold_reference_price_snapshots
      (id,currency,minor_digits,price_minor_per_gram_scaled,rate_source,effective_at,captured_at)
      VALUES ('gold-egp-replace','EGP',2,500000000000,'approved-gold-source',
        '2026-10-24T00:00:00Z','2026-10-24T00:01:00Z')`).run();

    expect(() => db.query(`INSERT OR REPLACE INTO gold_reference_price_snapshots
      SELECT 'gold-price-replacement',currency,minor_digits,gold_purity_ppm,
        price_minor_per_gram_scaled,price_scale,rate_source,source_reference,
        effective_at,captured_at,created_at
      FROM gold_reference_price_snapshots WHERE id='gold-usd-replace'`).run())
      .toThrow(/gold reference price snapshot identities cannot be replaced/);

    db.query(`INSERT INTO gold_reference_conversions
      (id,source_price_snapshot_id,target_price_snapshot_id,purpose,reference_type,
       reference_id,source_amount_minor,source_currency,target_amount_minor,
       target_currency,rounding_rule,conversion_rule_version)
      VALUES ('gold-conversion-replace','gold-usd-replace','gold-egp-replace',
        'reporting','order','gold-order-replace',1000,'USD',5000,'EGP',
        'half_up','fx-gold-reference-v1')`).run();

    expect(() => db.query(`INSERT OR REPLACE INTO gold_reference_conversions
      SELECT 'gold-conversion-replacement',source_price_snapshot_id,
        target_price_snapshot_id,purpose,reference_type,reference_id,
        source_amount_minor,source_currency,target_amount_minor,target_currency,
        rounding_rule,conversion_rule_version,created_at
      FROM gold_reference_conversions WHERE id='gold-conversion-replace'`).run())
      .toThrow(/gold reference conversion identities cannot be replaced/);

    expect(db.query("SELECT id,rate_scaled FROM exchange_rate_snapshots WHERE id='fx-usd-egp'").get())
      .toEqual({ id: "fx-usd-egp", rate_scaled: 5000000000 });
    expect(db.query("SELECT id,source_amount_minor,target_amount_minor FROM currency_conversions").all())
      .toEqual([{ id: "conversion-1", source_amount_minor: 1000, target_amount_minor: 50000 }]);
    expect(db.query("SELECT id,price_minor_per_gram_scaled FROM gold_reference_price_snapshots WHERE id='gold-usd-replace'").get())
      .toEqual({ id: "gold-usd-replace", price_minor_per_gram_scaled: 10000000000 });
    expect(db.query("SELECT id,source_amount_minor,target_amount_minor FROM gold_reference_conversions").all())
      .toEqual([{ id: "gold-conversion-replace", source_amount_minor: 1000, target_amount_minor: 5000 }]);
  } finally {
    db.close();
  }
});


test("0169 rejects gold-reference settlement conversions at the SQL boundary", () => {
  const db = createMigratedDatabase();
  try {
    db.query(`INSERT INTO gold_reference_price_snapshots
      (id,currency,minor_digits,price_minor_per_gram_scaled,rate_source,effective_at,captured_at)
      VALUES ('gold-settlement-usd','USD',2,10000000000,'approved-test-source',
        '2026-10-24T00:00:00Z','2026-10-24T00:01:00Z')`).run();
    db.query(`INSERT INTO gold_reference_price_snapshots
      (id,currency,minor_digits,price_minor_per_gram_scaled,rate_source,effective_at,captured_at)
      VALUES ('gold-settlement-egp','EGP',2,500000000000,'approved-test-source',
        '2026-10-24T00:00:00Z','2026-10-24T00:01:00Z')`).run();

    expect(() => db.query(`INSERT INTO gold_reference_conversions
      (id,source_price_snapshot_id,target_price_snapshot_id,purpose,reference_type,
       reference_id,source_amount_minor,source_currency,target_amount_minor,
       target_currency,rounding_rule,conversion_rule_version)
      VALUES ('gold-settlement-blocked','gold-settlement-usd','gold-settlement-egp',
        'settlement','order','order-settlement-blocked',1000,'USD',5000,'EGP',
        'half_up','fx-gold-reference-v1')`).run())
      .toThrow(/gold-reference settlement conversions are blocked/);

    expect(db.query("SELECT COUNT(*) AS count FROM gold_reference_conversions WHERE purpose='settlement'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});
