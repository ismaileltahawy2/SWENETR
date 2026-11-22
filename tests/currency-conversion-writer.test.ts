import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  findExistingCurrencyConversionForRetry,
  persistCurrencyConversion,
  type CurrencyConversionDatabase,
} from "../src/lib/commerce/currency-conversion-writer";

function createMigratedDatabase() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(`
    CREATE TABLE exchange_rate_snapshots (
      id TEXT PRIMARY KEY,
      source_currency TEXT NOT NULL,
      target_currency TEXT NOT NULL,
      rate_scaled INTEGER NOT NULL,
      rate_scale INTEGER NOT NULL,
      rate_source TEXT NOT NULL,
      effective_at TEXT NOT NULL,
      captured_at TEXT NOT NULL
    );
    CREATE TABLE currency_conversions (
      id TEXT PRIMARY KEY,
      rate_snapshot_id TEXT NOT NULL REFERENCES exchange_rate_snapshots(id),
      purpose TEXT NOT NULL,
      reference_type TEXT NOT NULL,
      reference_id TEXT NOT NULL,
      source_amount_minor TEXT NOT NULL,
      source_currency TEXT NOT NULL,
      target_amount_minor TEXT NOT NULL,
      target_currency TEXT NOT NULL,
      source_minor_digits INTEGER NOT NULL,
      target_minor_digits INTEGER NOT NULL,
      rounding_rule TEXT NOT NULL,
      conversion_rule_version TEXT NOT NULL,
      UNIQUE(purpose, reference_type, reference_id)
    );
  `);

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
      };
    },
  };
  return { sqlite, db };
}

const historicalRequest = {
  purpose: "comparison" as const,
  referenceType: "order",
  referenceId: "order-historical-1",
  rateSnapshotId: "fx-writer-usd-egp",
  sourceAmountMinor: 1_000n,
  sourceCurrency: "USD",
  targetAmountMinor: 50_000n,
  targetCurrency: "EGP",
  sourceMinorDigits: 2,
  targetMinorDigits: 2,
  roundingRule: "half_up" as const,
  conversionRuleVersion: "fx-minor-units-v1",
};

function insertHistoricalConversion(sqlite: Database) {
  sqlite.query(`
    INSERT INTO exchange_rate_snapshots
      (id,source_currency,target_currency,rate_scaled,rate_scale,rate_source,effective_at,captured_at)
    VALUES (?,?,?,?,?,?,?,?)
  `).run(
    "fx-writer-usd-egp",
    "USD",
    "EGP",
    5_000_000_000,
    100_000_000,
    "test-fixture",
    "2026-11-22T00:00:00.000Z",
    "2026-11-22T00:00:00.000Z",
  );
  sqlite.query(`
    INSERT INTO currency_conversions
      (id, rate_snapshot_id, purpose, reference_type, reference_id,
       source_amount_minor, source_currency, target_amount_minor, target_currency,
       source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "historical-comparison-row",
    "fx-writer-usd-egp",
    "comparison",
    "order",
    "order-historical-1",
    "1000",
    "USD",
    "50000",
    "EGP",
    2,
    2,
    "half_up",
    "fx-minor-units-v1",
  );
}

describe("persistCurrencyConversion — retired writer", () => {
  test("rejects reporting writes before any database access", async () => {
    const untouchedDb = {
      prepare() {
        throw new Error("Database must not be accessed for retired reporting FX");
      },
    } as unknown as CurrencyConversionDatabase;

    await expect(persistCurrencyConversion(untouchedDb, {
      ...historicalRequest,
      purpose: "reporting",
    })).rejects.toThrow(/Legacy financial FX conversions are disabled/);
  });

  test("rejects comparison writes before any database access", async () => {
    const untouchedDb = {
      prepare() {
        throw new Error("Database must not be accessed for retired comparison FX");
      },
    } as unknown as CurrencyConversionDatabase;

    await expect(persistCurrencyConversion(untouchedDb, historicalRequest))
      .rejects.toThrow(/Legacy financial FX conversions are disabled/);
  });

  test("rejects settlement and unknown purposes before any database access", async () => {
    const untouchedDb = {
      prepare() {
        throw new Error("Database must not be accessed for unsupported FX purpose");
      },
    } as unknown as CurrencyConversionDatabase;

    const settlement = {
      ...historicalRequest,
      purpose: "settlement",
    } as Parameters<typeof persistCurrencyConversion>[1];
    const unknown = {
      ...historicalRequest,
      purpose: "unknown-purpose",
    } as Parameters<typeof persistCurrencyConversion>[1];

    await expect(persistCurrencyConversion(untouchedDb, settlement))
      .rejects.toThrow(/Settlement conversions are not allowed/);
    await expect(persistCurrencyConversion(untouchedDb, unknown))
      .rejects.toThrow(/Unsupported currency conversion purpose/);
  });
});

describe("findExistingCurrencyConversionForRetry — historical read-only lookup", () => {
  test("returns an existing historical row without recalculating its stored precision or target amount", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      insertHistoricalConversion(sqlite);
      const found = await findExistingCurrencyConversionForRetry(db, historicalRequest);

      expect(found).toEqual({
        id: "historical-comparison-row",
        purpose: "comparison",
        referenceType: "order",
        referenceId: "order-historical-1",
        rateSnapshotId: "fx-writer-usd-egp",
        sourceAmountMinor: 1_000n,
        sourceCurrency: "USD",
        targetAmountMinor: 50_000n,
        targetCurrency: "EGP",
        sourceMinorDigits: 2,
        targetMinorDigits: 2,
        roundingRule: "half_up",
        conversionRuleVersion: "fx-minor-units-v1",
      });
    } finally {
      sqlite.close();
    }
  });

  test("returns null when no historical row exists", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      await expect(findExistingCurrencyConversionForRetry(db, historicalRequest))
        .resolves.toBeNull();
    } finally {
      sqlite.close();
    }
  });

  test("rejects a historical row whose immutable source amount conflicts with the request", async () => {
    const { sqlite, db } = createMigratedDatabase();
    try {
      insertHistoricalConversion(sqlite);
      await expect(findExistingCurrencyConversionForRetry(db, {
        ...historicalRequest,
        sourceAmountMinor: 2_000n,
      })).rejects.toThrow(/Existing conversion conflicts with the authorized business snapshot/);
    } finally {
      sqlite.close();
    }
  });
});
