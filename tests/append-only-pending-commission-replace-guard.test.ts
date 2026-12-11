import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE commission_pending_destination_lines (
      id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,vault_id TEXT,line_index INTEGER,
      UNIQUE(vault_id,idempotency_key),UNIQUE(vault_id,line_index)
    );
    CREATE TABLE commission_pending_budget_surplus_entries (
      id TEXT PRIMARY KEY,destination_line_id TEXT UNIQUE,idempotency_key TEXT UNIQUE
    );
    CREATE TABLE commission_pending_destination_plan_commits (
      id TEXT PRIMARY KEY,vault_id TEXT UNIQUE,order_id TEXT UNIQUE,idempotency_key TEXT UNIQUE
    );
    CREATE TABLE commission_pending_referral_v4_plans (
      id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,vault_id TEXT,unit_domain TEXT,
      UNIQUE(vault_id,unit_domain)
    );
    CREATE TABLE commission_pending_referral_v4_lines (
      id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,plan_id TEXT,line_index INTEGER,
      UNIQUE(plan_id,line_index)
    );
    CREATE TABLE commission_pending_referral_v4_budget_surplus_entries (
      id TEXT PRIMARY KEY,line_id TEXT UNIQUE,idempotency_key TEXT UNIQUE
    );
    CREATE TABLE commission_pending_referral_v4_plan_commits (
      id TEXT PRIMARY KEY,plan_id TEXT UNIQUE,vault_id TEXT UNIQUE,order_id TEXT UNIQUE,
      idempotency_key TEXT UNIQUE
    );
    CREATE TABLE commission_pending_tahawy_lines (
      id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,vault_id TEXT,line_index INTEGER,
      UNIQUE(vault_id,line_index)
    );
    CREATE TABLE commission_pending_tahawy_plan_commits (
      id TEXT PRIMARY KEY,vault_id TEXT UNIQUE,idempotency_key TEXT UNIQUE
    );
    CREATE TABLE commission_pending_referral_v4_tahawy_plans (
      id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,vault_id TEXT,unit_domain TEXT,
      UNIQUE(vault_id,unit_domain)
    );
    CREATE TABLE commission_pending_referral_v4_tahawy_lines (
      id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,plan_id TEXT,line_index INTEGER,
      UNIQUE(plan_id,line_index)
    );
    CREATE TABLE commission_pending_referral_v4_tahawy_budget_surplus_entries (
      id TEXT PRIMARY KEY,line_id TEXT UNIQUE,idempotency_key TEXT UNIQUE
    );
    CREATE TABLE commission_pending_referral_v4_tahawy_plan_commits (
      id TEXT PRIMARY KEY,plan_id TEXT UNIQUE,vault_id TEXT UNIQUE,order_id TEXT UNIQUE,
      idempotency_key TEXT UNIQUE
    );
    CREATE TABLE commission_referral_held_components (
      id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,settlement_id TEXT,component_key TEXT,
      UNIQUE(settlement_id,component_key)
    );
  `);
  const migration = readFileSync(
    new URL("../migrations/0375_block_replace_on_pending_commission_ledgers.sql", import.meta.url),
    "utf8",
  );
  applyTestMigration(db,"0375_block_replace_on_pending_commission_ledgers.sql",migration);
  return db;
}

test("SQLite REPLACE cannot erase pending commission, referral, TAHAWY, or held-component projections", () => {
  const db = createDatabase();
  try {
    const cases: Array<{table:string;insert:string;replace:string;select:string}> = [
      {
        table:"commission_pending_destination_lines",
        insert:"INSERT INTO commission_pending_destination_lines VALUES ('a','key-a','vault-a',1)",
        replace:"INSERT OR REPLACE INTO commission_pending_destination_lines VALUES ('b','key-b','vault-a',1)",
        select:"SELECT id FROM commission_pending_destination_lines WHERE vault_id='vault-a'",
      },
      {
        table:"commission_pending_budget_surplus_entries",
        insert:"INSERT INTO commission_pending_budget_surplus_entries VALUES ('a','line-a','key-a')",
        replace:"INSERT OR REPLACE INTO commission_pending_budget_surplus_entries VALUES ('b','line-a','key-b')",
        select:"SELECT id FROM commission_pending_budget_surplus_entries WHERE destination_line_id='line-a'",
      },
      {
        table:"commission_pending_destination_plan_commits",
        insert:"INSERT INTO commission_pending_destination_plan_commits VALUES ('a','vault-a','order-a','key-a')",
        replace:"INSERT OR REPLACE INTO commission_pending_destination_plan_commits VALUES ('b','vault-a','order-b','key-b')",
        select:"SELECT id FROM commission_pending_destination_plan_commits WHERE vault_id='vault-a'",
      },
      {
        table:"commission_pending_referral_v4_plans",
        insert:"INSERT INTO commission_pending_referral_v4_plans VALUES ('a','key-a','vault-a','currency_minor')",
        replace:"INSERT OR REPLACE INTO commission_pending_referral_v4_plans VALUES ('b','key-b','vault-a','currency_minor')",
        select:"SELECT id FROM commission_pending_referral_v4_plans WHERE vault_id='vault-a'",
      },
      {
        table:"commission_pending_referral_v4_lines",
        insert:"INSERT INTO commission_pending_referral_v4_lines VALUES ('a','key-a','plan-a',1)",
        replace:"INSERT OR REPLACE INTO commission_pending_referral_v4_lines VALUES ('b','key-b','plan-a',1)",
        select:"SELECT id FROM commission_pending_referral_v4_lines WHERE plan_id='plan-a'",
      },
      {
        table:"commission_pending_referral_v4_budget_surplus_entries",
        insert:"INSERT INTO commission_pending_referral_v4_budget_surplus_entries VALUES ('a','line-a','key-a')",
        replace:"INSERT OR REPLACE INTO commission_pending_referral_v4_budget_surplus_entries VALUES ('b','line-a','key-b')",
        select:"SELECT id FROM commission_pending_referral_v4_budget_surplus_entries WHERE line_id='line-a'",
      },
      {
        table:"commission_pending_referral_v4_plan_commits",
        insert:"INSERT INTO commission_pending_referral_v4_plan_commits VALUES ('a','plan-a','vault-a','order-a','key-a')",
        replace:"INSERT OR REPLACE INTO commission_pending_referral_v4_plan_commits VALUES ('b','plan-a','vault-b','order-b','key-b')",
        select:"SELECT id FROM commission_pending_referral_v4_plan_commits WHERE plan_id='plan-a'",
      },
      {
        table:"commission_pending_tahawy_lines",
        insert:"INSERT INTO commission_pending_tahawy_lines VALUES ('a','key-a','vault-a',1)",
        replace:"INSERT OR REPLACE INTO commission_pending_tahawy_lines VALUES ('b','key-b','vault-a',1)",
        select:"SELECT id FROM commission_pending_tahawy_lines WHERE vault_id='vault-a'",
      },
      {
        table:"commission_pending_tahawy_plan_commits",
        insert:"INSERT INTO commission_pending_tahawy_plan_commits VALUES ('a','vault-a','key-a')",
        replace:"INSERT OR REPLACE INTO commission_pending_tahawy_plan_commits VALUES ('b','vault-a','key-b')",
        select:"SELECT id FROM commission_pending_tahawy_plan_commits WHERE vault_id='vault-a'",
      },
      {
        table:"commission_pending_referral_v4_tahawy_plans",
        insert:"INSERT INTO commission_pending_referral_v4_tahawy_plans VALUES ('a','key-a','vault-a','tahawy_units')",
        replace:"INSERT OR REPLACE INTO commission_pending_referral_v4_tahawy_plans VALUES ('b','key-b','vault-a','tahawy_units')",
        select:"SELECT id FROM commission_pending_referral_v4_tahawy_plans WHERE vault_id='vault-a'",
      },
      {
        table:"commission_pending_referral_v4_tahawy_lines",
        insert:"INSERT INTO commission_pending_referral_v4_tahawy_lines VALUES ('a','key-a','plan-a',1)",
        replace:"INSERT OR REPLACE INTO commission_pending_referral_v4_tahawy_lines VALUES ('b','key-b','plan-a',1)",
        select:"SELECT id FROM commission_pending_referral_v4_tahawy_lines WHERE plan_id='plan-a'",
      },
      {
        table:"commission_pending_referral_v4_tahawy_budget_surplus_entries",
        insert:"INSERT INTO commission_pending_referral_v4_tahawy_budget_surplus_entries VALUES ('a','line-a','key-a')",
        replace:"INSERT OR REPLACE INTO commission_pending_referral_v4_tahawy_budget_surplus_entries VALUES ('b','line-a','key-b')",
        select:"SELECT id FROM commission_pending_referral_v4_tahawy_budget_surplus_entries WHERE line_id='line-a'",
      },
      {
        table:"commission_pending_referral_v4_tahawy_plan_commits",
        insert:"INSERT INTO commission_pending_referral_v4_tahawy_plan_commits VALUES ('a','plan-a','vault-a','order-a','key-a')",
        replace:"INSERT OR REPLACE INTO commission_pending_referral_v4_tahawy_plan_commits VALUES ('b','plan-a','vault-b','order-b','key-b')",
        select:"SELECT id FROM commission_pending_referral_v4_tahawy_plan_commits WHERE plan_id='plan-a'",
      },
      {
        table:"commission_referral_held_components",
        insert:"INSERT INTO commission_referral_held_components VALUES ('a','key-a','settlement-a','component-a')",
        replace:"INSERT OR REPLACE INTO commission_referral_held_components VALUES ('b','key-b','settlement-a','component-a')",
        select:"SELECT id FROM commission_referral_held_components WHERE settlement_id='settlement-a'",
      },
    ];

    for (const item of cases) {
      db.exec(item.insert);
      expect(() => db.exec(item.replace)).toThrow(/cannot be replaced/);
      expect(db.query(item.select).get()).toEqual({id:"a"});
    }
  } finally {
    db.close();
  }
});
