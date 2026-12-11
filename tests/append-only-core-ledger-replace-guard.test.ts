import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

test("SQLite REPLACE cannot erase core financial, budget-surplus, TAHAWY or identity evidence", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE commission_allocations (
        id TEXT PRIMARY KEY,order_id TEXT UNIQUE,idempotency_key TEXT UNIQUE
      );
      CREATE TABLE budget_surplus_entries (
        id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,allocation_id TEXT,
        bucket_key TEXT,reason TEXT,UNIQUE(allocation_id,bucket_key,reason)
      );
      CREATE TABLE budget_surplus_tahawy_entries (
        id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,allocation_id TEXT,
        component_key TEXT,reason TEXT,UNIQUE(allocation_id,component_key,reason)
      );
      CREATE TABLE commission_reserves (
        id TEXT PRIMARY KEY,allocation_id TEXT,bucket_key TEXT,reason TEXT,
        UNIQUE(allocation_id,bucket_key,reason)
      );
      CREATE TABLE association_pool_rewards (
        id TEXT PRIMARY KEY,order_id TEXT,merchant_id TEXT,
        UNIQUE(order_id,merchant_id)
      );
      CREATE TABLE referral_tree_edges (
        id TEXT PRIMARY KEY,child_user_id TEXT UNIQUE
      );
      CREATE TABLE referral_tree_rewards (
        id TEXT PRIMARY KEY,allocation_id TEXT,beneficiary_user_id TEXT,
        UNIQUE(allocation_id,beneficiary_user_id)
      );
      CREATE TABLE tahawy_aggregation_book_entries (
        id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,entry_kind TEXT NOT NULL,
        source_entitlement_type TEXT,source_entitlement_id TEXT,compensates_entry_id TEXT
      );
      CREATE TABLE user_referral_codes (
        user_id TEXT PRIMARY KEY,referral_code TEXT UNIQUE
      );
      CREATE TABLE canonical_product_identities (
        id TEXT PRIMARY KEY,brand TEXT NOT NULL,model TEXT NOT NULL,variant TEXT NOT NULL,
        capacity_spec TEXT NOT NULL,memory_spec TEXT NOT NULL,color TEXT NOT NULL,
        condition TEXT NOT NULL,region_version TEXT NOT NULL,barcode TEXT NOT NULL,
        canonical_key TEXT UNIQUE,verification_status TEXT NOT NULL,verified_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE canonical_product_identity_events (
        id TEXT PRIMARY KEY
      );
      CREATE TABLE identity_review_events (
        id TEXT PRIMARY KEY
      );
      CREATE TABLE merchant_association_memberships (
        merchant_id TEXT PRIMARY KEY,status TEXT NOT NULL,policy_version TEXT NOT NULL,
        joined_at TEXT NOT NULL
      );
    `);
    const migration = readFileSync(
      new URL("../migrations/0378_block_replace_on_core_financial_and_identity_ledgers.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0378_block_replace_on_core_financial_and_identity_ledgers.sql",migration);
    const budgetSurplusMigration = readFileSync(
      new URL("../migrations/0260_budget_surplus_source_no_replace_guards.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0260_budget_surplus_source_no_replace_guards.sql",budgetSurplusMigration);
    const tahawyMigration = readFileSync(
      new URL("../migrations/0272_tahawy_aggregation_no_replace_guard.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0272_tahawy_aggregation_no_replace_guard.sql",tahawyMigration);
    const membershipMigration = readFileSync(
      new URL("../migrations/0380_block_replace_on_association_membership_identity.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0380_block_replace_on_association_membership_identity.sql",membershipMigration);
    const canonicalIdentityMigration = readFileSync(
      new URL("../migrations/0382_protect_canonical_product_identity_registry.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0382_protect_canonical_product_identity_registry.sql",canonicalIdentityMigration);

    const cases = [
      {
        insert:"INSERT INTO commission_allocations VALUES ('allocation-a','order-a','allocation-key-a')",
        replace:"INSERT OR REPLACE INTO commission_allocations VALUES ('allocation-b','order-a','allocation-key-b')",
        select:"SELECT id FROM commission_allocations WHERE order_id='order-a'",
      },
      {
        insert:"INSERT INTO budget_surplus_entries VALUES ('surplus-a','surplus-key-a','allocation-a','horizontal','verified_absent')",
        replace:"INSERT OR REPLACE INTO budget_surplus_entries VALUES ('surplus-b','surplus-key-b','allocation-a','horizontal','verified_absent')",
        select:"SELECT id FROM budget_surplus_entries WHERE allocation_id='allocation-a' AND bucket_key='horizontal'",
      },
      {
        insert:"INSERT INTO budget_surplus_tahawy_entries VALUES ('tahawy-surplus-a','tahawy-surplus-key-a','allocation-a','vertical','verified_absent')",
        replace:"INSERT OR REPLACE INTO budget_surplus_tahawy_entries VALUES ('tahawy-surplus-b','tahawy-surplus-key-b','allocation-a','vertical','verified_absent')",
        select:"SELECT id FROM budget_surplus_tahawy_entries WHERE allocation_id='allocation-a' AND component_key='vertical'",
      },
      {
        insert:"INSERT INTO commission_reserves VALUES ('reserve-a','allocation-a','referral','held_for_review')",
        replace:"INSERT OR REPLACE INTO commission_reserves VALUES ('reserve-b','allocation-a','referral','held_for_review')",
        select:"SELECT id FROM commission_reserves WHERE allocation_id='allocation-a'",
      },
      {
        insert:"INSERT INTO association_pool_rewards VALUES ('association-a','order-a','merchant-a')",
        replace:"INSERT OR REPLACE INTO association_pool_rewards VALUES ('association-b','order-a','merchant-a')",
        select:"SELECT id FROM association_pool_rewards WHERE order_id='order-a'",
      },
      {
        insert:"INSERT INTO referral_tree_edges VALUES ('edge-a','child-a')",
        replace:"INSERT OR REPLACE INTO referral_tree_edges VALUES ('edge-b','child-a')",
        select:"SELECT id FROM referral_tree_edges WHERE child_user_id='child-a'",
      },
      {
        insert:"INSERT INTO referral_tree_rewards VALUES ('tree-reward-a','allocation-a','beneficiary-a')",
        replace:"INSERT OR REPLACE INTO referral_tree_rewards VALUES ('tree-reward-b','allocation-a','beneficiary-a')",
        select:"SELECT id FROM referral_tree_rewards WHERE allocation_id='allocation-a'",
      },
      {
        insert:"INSERT INTO tahawy_aggregation_book_entries VALUES ('claim-a','claim-key-a','claim','order','order-a',NULL)",
        replace:"INSERT OR REPLACE INTO tahawy_aggregation_book_entries VALUES ('claim-b','claim-key-b','claim','order','order-a',NULL)",
        select:"SELECT id FROM tahawy_aggregation_book_entries WHERE entry_kind='claim' AND source_entitlement_id='order-a'",
      },
      {
        insert:"INSERT INTO user_referral_codes VALUES ('user-a','code-a')",
        replace:"INSERT OR REPLACE INTO user_referral_codes VALUES ('user-a','code-b')",
        select:"SELECT referral_code FROM user_referral_codes WHERE user_id='user-a'",
      },
      {
        insert:"INSERT INTO canonical_product_identity_events VALUES ('identity-event-a')",
        replace:"INSERT OR REPLACE INTO canonical_product_identity_events VALUES ('identity-event-a')",
        select:"SELECT id FROM canonical_product_identity_events",
      },
      {
        insert:"INSERT INTO identity_review_events VALUES ('review-event-a')",
        replace:"INSERT OR REPLACE INTO identity_review_events VALUES ('review-event-a')",
        select:"SELECT id FROM identity_review_events",
      },
      {
        insert:"INSERT INTO merchant_association_memberships VALUES ('merchant-a','suspended','association-v1','2026-12-11')",
        replace:"INSERT OR REPLACE INTO merchant_association_memberships VALUES ('merchant-a','active','association-v2','2026-12-12')",
        select:"SELECT merchant_id,status FROM merchant_association_memberships",
      },
    ];

    for (const item of cases) {
      db.exec(item.insert);
      expect(() => db.exec(item.replace)).toThrow(/cannot be replaced/);
    }

    expect(db.query("SELECT id FROM commission_allocations WHERE order_id='order-a'").get())
      .toEqual({id:"allocation-a"});
    expect(db.query("SELECT id FROM budget_surplus_entries WHERE allocation_id='allocation-a' AND bucket_key='horizontal'").get())
      .toEqual({id:"surplus-a"});
    expect(db.query("SELECT id FROM budget_surplus_tahawy_entries WHERE allocation_id='allocation-a' AND component_key='vertical'").get())
      .toEqual({id:"tahawy-surplus-a"});
    expect(db.query("SELECT id FROM commission_reserves WHERE allocation_id='allocation-a'").get())
      .toEqual({id:"reserve-a"});
    expect(db.query("SELECT id FROM association_pool_rewards WHERE order_id='order-a'").get())
      .toEqual({id:"association-a"});
    expect(db.query("SELECT id FROM referral_tree_edges WHERE child_user_id='child-a'").get())
      .toEqual({id:"edge-a"});
    expect(db.query("SELECT id FROM referral_tree_rewards WHERE allocation_id='allocation-a'").get())
      .toEqual({id:"tree-reward-a"});
    expect(db.query("SELECT referral_code FROM user_referral_codes WHERE user_id='user-a'").get())
      .toEqual({referral_code:"code-a"});
    expect(db.query("SELECT id FROM canonical_product_identity_events").get())
      .toEqual({id:"identity-event-a"});

    db.query(`
      INSERT INTO canonical_product_identities
        (id,brand,model,variant,capacity_spec,memory_spec,color,condition,region_version,
         barcode,canonical_key,verification_status,verified_at,created_at)
      VALUES ('canonical-a','Brand','Model','','','','','new','','','brand-model',
        'unverified',NULL,'2026-12-11T00:00:00.000Z')
    `).run();
    expect(() => db.query(
      "INSERT OR REPLACE INTO canonical_product_identities VALUES ('canonical-b','brand-model','verified')",
    ).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(
      "DELETE FROM canonical_product_identities WHERE id='canonical-a'",
    ).run()).toThrow(/identity is permanent/);
    expect(() => db.query(
      "UPDATE canonical_product_identities SET brand='Changed' WHERE id='canonical-a'",
    ).run()).toThrow(/identity facts are immutable/);
    expect(() => db.query(
      "UPDATE canonical_product_identities SET verification_status='verified',verified_at=NULL WHERE id='canonical-a'",
    ).run()).toThrow(/verified_at must match/);
    db.query(
      "UPDATE canonical_product_identities SET verification_status='verified',verified_at='2026-12-11T00:01:00.000Z' WHERE id='canonical-a'",
    ).run();
    expect(db.query("SELECT id,verification_status FROM canonical_product_identities").get())
      .toEqual({id:"canonical-a",verification_status:"verified"});
    expect(db.query("SELECT id FROM identity_review_events").get())
      .toEqual({id:"review-event-a"});
    expect(db.query("SELECT merchant_id,status FROM merchant_association_memberships").get())
      .toEqual({merchant_id:"merchant-a",status:"suspended"});
    expect(() => db.query(
      "DELETE FROM merchant_association_memberships WHERE merchant_id='merchant-a'",
    ).run()).toThrow(/membership history is permanent/);
  } finally {
    db.close();
  }
});
