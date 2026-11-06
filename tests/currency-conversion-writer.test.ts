import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { findExistingCurrencyConversionForRetry, persistCurrencyConversion, type CurrencyConversionDatabase } from "../src/lib/commerce/currency-conversion-writer";
import { resolveFulfilledOrderReportingConversion } from "../src/lib/commerce/fulfilled-order-reporting-conversion";

function createMigratedDatabase() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) sqlite.exec(sql);
  }
  sqlite.query(`INSERT INTO exchange_rate_snapshots
    (id, source_currency, target_currency, rate_scaled, rate_scale, rate_source, effective_at, captured_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      "fx-writer-usd-egp", "USD", "EGP", 5000000000, 100000000,
      "approved-test-source", "2026-10-24T04:00:00Z", "2026-10-24T04:01:00Z",
    );

  const db: CurrencyConversionDatabase = {
    prepare(query: string) {
      let values: Array<string | number | null> = [];
      return {
        bind(...next: Array<string | number | null>) {
          values = next;
          return this;
        },
        async first<T>() {
          return (sqlite.query(query).get(...values) as T | null) ?? null;
        },
        async run() {
          const result = sqlite.query(query).run(...values);
          return { success: true, meta: { changes: result.changes } };
        },
      };
    },
  };
  return { sqlite, db };
}

const request = {
  purpose: "comparison" as const,
  referenceType: "order",
  referenceId: "order-writer-1",
  rateSnapshotId: "fx-writer-usd-egp",
  sourceAmountMinor: 1000n,
  sourceCurrency: "USD",
  targetAmountMinor: 50000n,
  targetCurrency: "EGP",
  sourceMinorDigits: 2,
  targetMinorDigits: 2,
  roundingRule: "half_up" as const,
  conversionRuleVersion: "fx-minor-units-v1",
};

describe("persistCurrencyConversion", () => {
  test("blocks EGP financial reporting writes before any database lookup", async () => {
    const untouchedDb = {
      prepare() {
        throw new Error("Database must not be accessed for financial reporting FX");
      },
    } as unknown as CurrencyConversionDatabase;

    await expect(persistCurrencyConversion(untouchedDb, {
      ...request,
      purpose: "reporting",
      targetCurrency: "EGP",
    })).rejects.toThrow(/Financial reporting FX conversions are disabled/);
  });

  test("blocks non-EGP reporting targets before historical retry lookup", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      sqlite.query(`INSERT INTO exchange_rate_snapshots
        (id, source_currency, target_currency, rate_scaled, rate_scale, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
          "fx-writer-usd-usd", "USD", "USD", 100000000, 100000000,
          "approved-test-source", "2026-10-24T04:00:00Z", "2026-10-24T04:01:00Z",
        );
      sqlite.query(`INSERT INTO currency_conversions
        (id, rate_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency,
         source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          "writer-historical-usd-target", "fx-writer-usd-usd", "reporting",
          "order", "order-writer-usd-target", "1000", "USD", "1000", "USD",
          2, 2, "half_up", "fx-minor-units-v1",
        );

      await expect(persistCurrencyConversion(db, {
        ...request,
        purpose: "reporting",
        referenceId: "order-writer-usd-target",
        rateSnapshotId: "fx-writer-usd-usd",
        targetAmountMinor: 1000n,
        targetCurrency: "USD",
      })).rejects.toThrow(/Financial reporting FX conversions are disabled/);

      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("creates once and reuses the same immutable row for an exact retry", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      const first = await persistCurrencyConversion(db, request);
      const retry = await persistCurrencyConversion(db, request);
      expect(first.outcome).toBe("created");
      expect(retry.outcome).toBe("reused");
      expect(retry.record.id).toBe(first.record.id);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects historical writer retries that change the computed result or precision policy", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      await persistCurrencyConversion(db, request);

      await expect(persistCurrencyConversion(db, {
        ...request,
        targetAmountMinor: 50001n,
      })).rejects.toThrow(/Conflicting currency conversion retry/);

      await expect(persistCurrencyConversion(db, {
        ...request,
        sourceMinorDigits: 3,
      })).rejects.toThrow(/Conflicting currency conversion retry/);

      await expect(persistCurrencyConversion(db, {
        ...request,
        targetMinorDigits: 3,
      })).rejects.toThrow(/Conflicting currency conversion retry/);

      await expect(persistCurrencyConversion(db, {
        ...request,
        roundingRule: "down",
      })).rejects.toThrow(/Conflicting currency conversion retry/);

      await expect(persistCurrencyConversion(db, {
        ...request,
        conversionRuleVersion: "fx-minor-units-v2",
      })).rejects.toThrow(/Conflicting currency conversion retry/);

      expect(sqlite.query("SELECT CAST(target_amount_minor AS TEXT) AS target_amount_minor, source_minor_digits, rounding_rule, conversion_rule_version FROM currency_conversions").get())
        .toEqual({
          target_amount_minor: "50000",
          source_minor_digits: 2,
          rounding_rule: "half_up",
          conversion_rule_version: "fx-minor-units-v1",
        });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("reuses a historical row before consulting current runtime precision", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      // The stored source precision intentionally differs from current Intl
      // metadata. A retry must preserve the historical row, not recalculate it.
      sqlite.query(`INSERT INTO currency_conversions
        (id, rate_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency,
         source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          "historical-fx-row", request.rateSnapshotId, request.purpose,
          request.referenceType, request.referenceId, "1000", "USD", "5000", "EGP",
          3, 2, "half_up", "fx-minor-units-v1",
        );

      const historicalRequest = {
        ...request,
        targetAmountMinor: 5000n,
        sourceMinorDigits: 3,
      };
      const retry = await persistCurrencyConversion(db, historicalRequest);
      expect(retry.outcome).toBe("reused");
      expect(retry.record.id).toBe("historical-fx-row");
      expect(retry.record.sourceMinorDigits).toBe(3);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects a historical retry when the trusted source amount changes", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      sqlite.query(`INSERT INTO currency_conversions
        (id, rate_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency,
         source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          "historical-fx-conflict", request.rateSnapshotId, request.purpose,
          request.referenceType, request.referenceId, "1000", "USD", "50000", "EGP",
          2, 2, "half_up", "fx-minor-units-v1",
        );
      await expect(persistCurrencyConversion(db, {
        ...request, sourceAmountMinor: 1001n, targetAmountMinor: 50050n,
      })).rejects.toThrow(/conflicts with the authorized business snapshot/);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects a historical retry when the requested FX target currency differs", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      sqlite.query(`INSERT INTO currency_conversions
        (id, rate_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency,
         source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          "historical-fx-target-conflict", request.rateSnapshotId, request.purpose,
          request.referenceType, request.referenceId, "1000", "USD", "50000", "EGP",
          2, 2, "half_up", "fx-minor-units-v1",
        );
      await expect(persistCurrencyConversion(db, {
        ...request, targetCurrency: "EUR",
      })).rejects.toThrow(/conflicts with the authorized business snapshot/);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("reporting service reuses historical conversion before runtime precision and performs no write", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      sqlite.query(`INSERT INTO currency_conversions
        (id, rate_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency,
         source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          "service-historical-row", request.rateSnapshotId, "reporting",
          "order", "fulfilled-order-service-1", "1000", "USD", "5000", "EGP",
          3, 2, "half_up", "fx-minor-units-v1",
        );

      const result = await resolveFulfilledOrderReportingConversion(
        db,
        { id: "fulfilled-order-service-1", totalMinor: 1000n, currency: "USD" },
        request.rateSnapshotId,
      );
      expect(result).toEqual({
        outcome: "reused",
        conversionId: "service-historical-row",
        targetAmountMinor: "5000",
        targetCurrency: "EGP",
      });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("reporting service blocks non-EGP targets before historical retry reuse while preserving read-only access", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      sqlite.query(`INSERT INTO exchange_rate_snapshots
        (id, source_currency, target_currency, rate_scaled, rate_scale, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
          "fx-writer-usd-usd", "USD", "USD", 100000000, 100000000,
          "approved-test-source", "2026-10-24T04:00:00Z", "2026-10-24T04:01:00Z",
        );
      sqlite.query(`INSERT INTO currency_conversions
        (id, rate_snapshot_id, purpose, reference_type, reference_id,
         source_amount_minor, source_currency, target_amount_minor, target_currency,
         source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          "service-historical-usd-target", "fx-writer-usd-usd", "reporting",
          "order", "fulfilled-order-service-usd-target", "1000", "USD", "1000", "USD",
          2, 2, "half_up", "fx-minor-units-v1",
        );

      await expect(resolveFulfilledOrderReportingConversion(
        db,
        { id: "fulfilled-order-service-usd-target", totalMinor: 1000n, currency: "USD" },
        "fx-writer-usd-usd",
      )).rejects.toThrow(/non-EGP target currencies are temporarily disabled/);

      const historical = await findExistingCurrencyConversionForRetry(db, {
        purpose: "reporting",
        referenceType: "order",
        referenceId: "fulfilled-order-service-usd-target",
        rateSnapshotId: "fx-writer-usd-usd",
        sourceAmountMinor: 1000n,
        sourceCurrency: "USD",
        targetCurrency: "USD",
      });
      expect(historical?.id).toBe("service-historical-usd-target");
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("reporting service cannot create a new financial FX conversion", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      await expect(resolveFulfilledOrderReportingConversion(
        db,
        { id: "fulfilled-order-service-new", totalMinor: 1000n, currency: "USD" },
        request.rateSnapshotId,
      )).rejects.toThrow(/Financial reporting FX conversions are disabled/);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("concurrent exact retries converge on one immutable row", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      const outcomes = await Promise.all(
        Array.from({ length: 12 }, () => persistCurrencyConversion(db, request)),
      );
      expect(outcomes.filter((result) => result.outcome === "created")).toHaveLength(1);
      expect(outcomes.filter((result) => result.outcome === "reused")).toHaveLength(11);
      expect(new Set(outcomes.map((result) => result.record.id)).size).toBe(1);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("concurrent conflicting payloads cannot overwrite the first immutable result", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      const outcomes = await Promise.allSettled([
        persistCurrencyConversion(db, request),
        persistCurrencyConversion(db, {
          ...request,
          sourceAmountMinor: 1001n,
          targetAmountMinor: 50050n,
        }),
      ]);

      expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(outcomes.filter((result) => result.status === "rejected")).toHaveLength(1);
      const stored = sqlite.query(
        "SELECT CAST(source_amount_minor AS TEXT) AS source_amount_minor, CAST(target_amount_minor AS TEXT) AS target_amount_minor FROM currency_conversions",
      ).all<{ source_amount_minor: string; target_amount_minor: string }>();
      expect(stored).toHaveLength(1);
      expect(
        stored[0].source_amount_minor === "1000" && stored[0].target_amount_minor === "50000" ||
        stored[0].source_amount_minor === "1001" && stored[0].target_amount_minor === "50050",
      ).toBe(true);
    } finally {
      sqlite.close();
    }
  });

  test("reconciles an unsuccessful insert acknowledgement when the row actually committed", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      const ambiguousAckDb: CurrencyConversionDatabase = {
        prepare(query: string) {
          const statement = db.prepare(query);
          return {
            bind(...values: Array<string | number | null>) {
              const bound = statement.bind(...values);
              return {
                bind: (...next: Array<string | number | null>) => bound.bind(...next),
                async first<T>() { return bound.first<T>(); },
                async run() {
                  if (query.includes("INSERT INTO currency_conversions")) {
                    await bound.run();
                    return { success: false, meta: { changes: 1 } };
                  }
                  return bound.run();
                },
              };
            },
            async first<T>() { return statement.first<T>(); },
            async run() { return statement.run(); },
          };
        },
      };

      const result = await persistCurrencyConversion(ambiguousAckDb, request);
      expect(result.outcome).toBe("reused");
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("confirms the persisted row when the adapter omits affected-row metadata", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      const metadataFreeDb: CurrencyConversionDatabase = {
        prepare(query: string) {
          const statement = db.prepare(query);
          return {
            bind(...values: Array<string | number | null>) {
              const bound = statement.bind(...values);
              return {
                bind: (...next: Array<string | number | null>) => bound.bind(...next),
                async first<T>() { return bound.first<T>(); },
                async run() {
                  const result = await bound.run();
                  return query.includes("INSERT INTO currency_conversions")
                    ? { success: true }
                    : result;
                },
              };
            },
            async first<T>() { return statement.first<T>(); },
            async run() { return statement.run(); },
          };
        },
      };

      const result = await persistCurrencyConversion(metadataFreeDb, request);
      expect(result.outcome).toBe("created");
      expect(result.record.id).toBeTruthy();
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("does not report success when the database confirms zero inserted rows", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      const ignoredInsertDb: CurrencyConversionDatabase = {
        prepare(query: string) {
          const statement = db.prepare(query);
          return {
            bind(...values: Array<string | number | null>) {
              const bound = statement.bind(...values);
              return {
                bind: (...next: Array<string | number | null>) => bound.bind(...next),
                async first<T>() { return bound.first<T>(); },
                async run() {
                  if (query.includes("INSERT INTO currency_conversions")) {
                    return { success: true, meta: { changes: 0 } };
                  }
                  return bound.run();
                },
              };
            },
            async first<T>() { return statement.first<T>(); },
            async run() { return statement.run(); },
          };
        },
      };

      await expect(persistCurrencyConversion(ignoredInsertDb, request))
        .rejects.toThrow(/Currency conversion insert did not confirm exactly one successful row/);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("reconciles a committed insert when the confirmation read fails once", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      let insertCommitted = false;
      let confirmationReadFailed = false;
      const flakyConfirmationDb: CurrencyConversionDatabase = {
        prepare(query: string) {
          const statement = db.prepare(query);
          return {
            bind(...values: Array<string | number | null>) {
              const bound = statement.bind(...values);
              return {
                bind: (...next: Array<string | number | null>) => bound.bind(...next),
                async first<T>() {
                  if (
                    insertCommitted &&
                    !confirmationReadFailed &&
                    query.includes("FROM currency_conversions")
                  ) {
                    confirmationReadFailed = true;
                    throw new Error("simulated one-time confirmation read outage");
                  }
                  return bound.first<T>();
                },
                async run() {
                  const result = await bound.run();
                  if (query.includes("INSERT INTO currency_conversions")) insertCommitted = true;
                  return result;
                },
              };
            },
            async first<T>() { return statement.first<T>(); },
            async run() { return statement.run(); },
          };
        },
      };

      const result = await persistCurrencyConversion(flakyConfirmationDb, request);
      expect(result.outcome).toBe("reused");
      expect(confirmationReadFailed).toBe(true);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("fails closed when an insert error cannot be reconciled by reading storage", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      let failReadAfterInsert = false;
      let insertWasAttempted = false;
      const unreliableDb: CurrencyConversionDatabase = {
        prepare(query: string) {
          const statement = db.prepare(query);
          return {
            bind(...values: Array<string | number | null>) {
              const bound = statement.bind(...values);
              return {
                bind: (...next: Array<string | number | null>) => bound.bind(...next),
                async first<T>() {
                  if (failReadAfterInsert && insertWasAttempted && query.includes("FROM currency_conversions")) {
                    throw new Error("simulated storage read outage");
                  }
                  return bound.first<T>();
                },
                async run() {
                  if (query.includes("INSERT INTO currency_conversions")) {
                    insertWasAttempted = true;
                    // Commit the row, then lose the response to model an ambiguous write.
                    await bound.run();
                    throw new Error("simulated lost insert response after commit");
                  }
                  return bound.run();
                },
              };
            },
            async first<T>() { return statement.first<T>(); },
            async run() { return statement.run(); },
          };
        },
      };
      // Simulate a committed insert with a lost response and failed reconciliation read.
      failReadAfterInsert = true;
      await expect(persistCurrencyConversion(unreliableDb, request))
        .rejects.toThrow(/outcome is indeterminate/);
      // The row exists despite the indeterminate result; once reads recover,
      // an exact retry must reuse it rather than insert a duplicate.
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
      failReadAfterInsert = false;
      const retry = await persistCurrencyConversion(unreliableDb, request);
      expect(retry.outcome).toBe("reused");
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects non-canonical reference identity before writing a row", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      await expect(persistCurrencyConversion(db, {
        ...request,
        referenceType: " order",
      })).rejects.toThrow(/referenceType must not contain surrounding whitespace/);

      await expect(persistCurrencyConversion(db, {
        ...request,
        referenceId: "order-writer-1 ",
      })).rejects.toThrow(/referenceId must not contain surrounding whitespace/);

      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects a conflicting retry and preserves the original stored result", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      const first = await persistCurrencyConversion(db, request);
      await expect(persistCurrencyConversion(db, {
        ...request,
        sourceAmountMinor: 1001n,
        targetAmountMinor: 50050n,
      })).rejects.toThrow(/Conflicting currency conversion retry/);
      expect(sqlite.query("SELECT id, CAST(target_amount_minor AS TEXT) AS target_amount_minor FROM currency_conversions").get())
        .toEqual({ id: first.record.id, target_amount_minor: "50000" });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("fails closed when the exchange-rate snapshot cannot be read", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      const unavailableSnapshotDb: CurrencyConversionDatabase = {
        prepare(query: string) {
          const statement = db.prepare(query);
          return {
            bind(...values: Array<string | number | null>) {
              const bound = statement.bind(...values);
              return {
                bind: (...next: Array<string | number | null>) => bound.bind(...next),
                async first<T>() {
                  if (query.includes("FROM exchange_rate_snapshots")) {
                    throw new Error("simulated snapshot storage outage");
                  }
                  return bound.first<T>();
                },
                async run() { return bound.run(); },
              };
            },
            async first<T>() { return statement.first<T>(); },
            async run() { return statement.run(); },
          };
        },
      };

      await expect(persistCurrencyConversion(unavailableSnapshotDb, request))
        .rejects.toThrow(/simulated snapshot storage outage/);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("persists the maximum signed 64-bit amount without converting it through JavaScript number", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      sqlite.query(`INSERT INTO exchange_rate_snapshots
        (id, source_currency, target_currency, rate_scaled, rate_scale, rate_source, effective_at, captured_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
          "fx-writer-usd-identity", "USD", "USD", 100000000, 100000000,
          "approved-test-source", "2026-10-24T04:00:00Z", "2026-10-24T04:01:00Z",
        );
      const maxSqliteInteger = (1n << 63n) - 1n;
      const result = await persistCurrencyConversion(db, {
        ...request,
        referenceId: "order-writer-max-int64",
        rateSnapshotId: "fx-writer-usd-identity",
        sourceAmountMinor: maxSqliteInteger,
        sourceCurrency: "USD",
        targetAmountMinor: maxSqliteInteger,
        targetCurrency: "USD",
        sourceMinorDigits: 2,
        targetMinorDigits: 2,
      });
      expect(result.outcome).toBe("created");
      expect(result.record.sourceAmountMinor).toBe(maxSqliteInteger);
      expect(result.record.targetAmountMinor).toBe(maxSqliteInteger);
      expect(sqlite.query(`SELECT CAST(source_amount_minor AS TEXT) AS source_amount_minor,
        CAST(target_amount_minor AS TEXT) AS target_amount_minor
        FROM currency_conversions WHERE reference_id=?`).get("order-writer-max-int64"))
        .toEqual({
          source_amount_minor: maxSqliteInteger.toString(),
          target_amount_minor: maxSqliteInteger.toString(),
        });
    } finally {
      sqlite.close();
    }
  });

  test("rejects unknown snapshots and out-of-range integer values before inserting", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      await expect(persistCurrencyConversion(db, {
        ...request,
        rateSnapshotId: "missing-snapshot",
      })).rejects.toThrow(/snapshot does not exist/);
      await expect(persistCurrencyConversion(db, {
        ...request,
        sourceAmountMinor: 1n << 63n,
      })).rejects.toThrow(/signed 64-bit/);
      await expect(persistCurrencyConversion(db, {
        ...request,
        targetAmountMinor: 1n << 63n,
      })).rejects.toThrow(/signed 64-bit/);
      await expect(persistCurrencyConversion(db, {
        ...request,
        sourceAmountMinor: -1n,
      })).rejects.toThrow();
      await expect(persistCurrencyConversion(db, {
        ...request,
        targetAmountMinor: -1n,
      })).rejects.toThrow();
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects caller-supplied currency precision that disagrees with runtime metadata", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      await expect(persistCurrencyConversion(db, {
        ...request,
        targetMinorDigits: 0,
      })).rejects.toThrow(/precision does not match runtime currency metadata/);
      await expect(persistCurrencyConversion(db, {
        ...request,
        targetCurrency: "ZZZ",
      })).rejects.toThrow();
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects caller-supplied source precision that disagrees with runtime metadata", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      await expect(persistCurrencyConversion(db, {
        ...request,
        sourceMinorDigits: 0,
      })).rejects.toThrow(/precision does not match runtime currency metadata/);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects a target amount that does not match the immutable rate snapshot", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      await expect(persistCurrencyConversion(db, {
        ...request,
        targetAmountMinor: 49_999n,
      })).rejects.toThrow(/Stored target amount does not match the rate snapshot and rounding rule/);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects currency codes that do not match the referenced rate snapshot", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      await expect(persistCurrencyConversion(db, {
        ...request,
        sourceCurrency: "EUR",
      })).rejects.toThrow(/Currency conversion currencies do not match the rate snapshot/);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("rejects unsupported purposes before touching the database", async () => {
    const untouchedDb: CurrencyConversionDatabase = {
      prepare() {
        throw new Error("Database must not be accessed for an unsupported purpose");
      },
    };

    await expect(persistCurrencyConversion(untouchedDb, {
      ...request,
      purpose: "settlement",
    } as never)).rejects.toThrow(
      /Settlement conversions are not allowed through the reporting\/comparison writer/,
    );

    await expect(persistCurrencyConversion(untouchedDb, {
      ...request,
      purpose: "unknown-purpose",
    } as never)).rejects.toThrow(/Unsupported currency conversion purpose/);
  });

  test("does not allow settlement through the reporting/comparison writer", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      await expect(persistCurrencyConversion(db, {
        ...request,
        purpose: "settlement",
      } as never)).rejects.toThrow(
        /Settlement conversions are not allowed through the reporting\/comparison writer/,
      );
      expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });
});


test("database blocks settlement conversions until the reviewed settlement workflow exists", () => {
  const { sqlite } = createMigratedDatabase();
  try {
    expect(() => sqlite.query(`
      INSERT INTO currency_conversions (
        id, rate_snapshot_id, purpose, reference_type, reference_id,
        source_amount_minor, source_currency, target_amount_minor, target_currency,
        source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version
      ) VALUES (?, ?, 'settlement', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "settlement-conversion-blocked", "fx-writer-usd-egp", "order", "order-settlement-1",
      1000, "USD", 50000, "EGP", 2, 2, "half_up", "fx-minor-units-v1",
    )).toThrow(/settlement currency conversions are blocked until reviewed settlement controls exist/);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM currency_conversions WHERE purpose='settlement'").get())
      .toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});


test("database rejects direct mutation or deletion of immutable FX evidence", async () => {
  const { sqlite, db } = createMigratedDatabase();
  try {
    await persistCurrencyConversion(db, request);

    expect(() => sqlite.query(
      "UPDATE exchange_rate_snapshots SET rate_scaled = rate_scaled + 1 WHERE id = ?",
    ).run("fx-writer-usd-egp"))
      .toThrow(/exchange rate snapshots are immutable/);
    expect(() => sqlite.query(
      "DELETE FROM exchange_rate_snapshots WHERE id = ?",
    ).run("fx-writer-usd-egp"))
      .toThrow(/exchange rate snapshots cannot be deleted/);

    expect(() => sqlite.query(
      "UPDATE currency_conversions SET target_amount_minor = target_amount_minor + 1 WHERE reference_id = ?",
    ).run(request.referenceId))
      .toThrow(/currency conversion records are immutable/);
    expect(() => sqlite.query(
      "DELETE FROM currency_conversions WHERE reference_id = ?",
    ).run(request.referenceId))
      .toThrow(/currency conversion records cannot be deleted/);

    expect(sqlite.query(
      "SELECT rate_scaled FROM exchange_rate_snapshots WHERE id = ?",
    ).get("fx-writer-usd-egp"))
      .toEqual({ rate_scaled: 5_000_000_000 });
    expect(sqlite.query(
      "SELECT CAST(target_amount_minor AS TEXT) AS target_amount_minor FROM currency_conversions WHERE reference_id = ?",
    ).get(request.referenceId))
      .toEqual({ target_amount_minor: "50000" });
  } finally {
    sqlite.close();
  }
});
