import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

test("SQLite REPLACE cannot erase legacy referral settlement, reclassification or reward evidence", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE commission_referral_settlements (
        id TEXT PRIMARY KEY,allocation_id TEXT UNIQUE,order_id TEXT UNIQUE,reserve_id TEXT UNIQUE,
        idempotency_key TEXT UNIQUE,currency TEXT,attribution_snapshot TEXT,status TEXT,
        created_at TEXT,committed_at TEXT
      );
      CREATE TABLE commission_reserve_reclassifications (
        id TEXT PRIMARY KEY,settlement_id TEXT,allocation_id TEXT,reserve_id TEXT,
        component_key TEXT,destination_kind TEXT,destination_id TEXT,amount_minor INTEGER,
        currency TEXT,idempotency_key TEXT UNIQUE,UNIQUE(destination_kind,destination_id,component_key)
      );
      CREATE TABLE transaction_referral_rewards (
        id TEXT PRIMARY KEY,allocation_id TEXT,order_id TEXT,beneficiary_merchant_id TEXT,
        referred_to_merchant_id TEXT,amount_minor INTEGER,currency TEXT,rule_version TEXT,
        eligibility_snapshot TEXT,status TEXT,created_at TEXT,
        UNIQUE(allocation_id,beneficiary_merchant_id)
      );
    `);
    const migration = readFileSync(
      new URL("../migrations/0377_block_replace_on_legacy_referral_settlement_ledgers.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0377_block_replace_on_legacy_referral_settlement_ledgers.sql",migration);

    db.query(`
      INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status)
      VALUES ('settlement-a','allocation-a','order-a','reserve-a','settlement-key-a',
        'EGP','{}','preparing')
    `).run();
    expect(() => db.query(`
      INSERT OR REPLACE INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status)
      VALUES ('settlement-b','allocation-a','order-b','reserve-b','settlement-key-b',
        'EGP','{}','preparing')
    `).run()).toThrow(/cannot be replaced/);

    db.query(`
      INSERT INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
      VALUES ('reclass-a','settlement-a','allocation-a','reserve-a','referral_tree',
        'referral_tree_reward','reward-a',100,'EGP','reclass-key-a')
    `).run();
    expect(() => db.query(`
      INSERT OR REPLACE INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
      VALUES ('reclass-b','settlement-a','allocation-a','reserve-a','referral_tree',
        'referral_tree_reward','reward-a',200,'EGP','reclass-key-b')
    `).run()).toThrow(/cannot be replaced/);

    db.query(`
      INSERT INTO transaction_referral_rewards
        (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
         amount_minor,currency,rule_version,eligibility_snapshot,status)
      VALUES ('transaction-reward-a','allocation-a','order-a','merchant-a','merchant-b',
        100,'EGP','legacy-v2','{}','held')
    `).run();
    expect(() => db.query(`
      INSERT OR REPLACE INTO transaction_referral_rewards
        (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
         amount_minor,currency,rule_version,eligibility_snapshot,status)
      VALUES ('transaction-reward-b','allocation-a','order-b','merchant-a','merchant-c',
        200,'EGP','legacy-v2','{}','held')
    `).run()).toThrow(/cannot be replaced/);

    expect(db.query("SELECT id,allocation_id FROM commission_referral_settlements").get())
      .toEqual({id:"settlement-a",allocation_id:"allocation-a"});
    expect(db.query("SELECT id,amount_minor FROM commission_reserve_reclassifications").get())
      .toEqual({id:"reclass-a",amount_minor:100});
    expect(db.query("SELECT id,amount_minor FROM transaction_referral_rewards").get())
      .toEqual({id:"transaction-reward-a",amount_minor:100});
  } finally {
    db.close();
  }
});
