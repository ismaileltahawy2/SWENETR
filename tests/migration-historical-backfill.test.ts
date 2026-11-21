import { Database } from "bun:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";

const migrationDirectory = join(import.meta.dir, "../migrations");

function applyMigration(db: Database, name: string) {
  const sql = readFileSync(join(migrationDirectory, name), "utf8");
  if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
}

function insertUser(db: Database, id: string, role: "customer" | "merchant" | "supplier") {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run(id, id, `${id}@example.invalid`, "test-hash", "test-salt", role);
}

test("0005 backfills merchants that existed before the Association membership trigger", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  try {
    applyMigration(db, "0001_init.sql");
    applyMigration(db, "0002_commerce_core.sql");
    applyMigration(db, "0003_rate_limits.sql");
    applyMigration(db, "0004_storefront_taxonomy_feedback.sql");

    insertUser(db, "legacy-merchant-a", "merchant");
    insertUser(db, "legacy-merchant-b", "merchant");
    insertUser(db, "legacy-customer", "customer");
    insertUser(db, "legacy-supplier", "supplier");

    expect(
      db.query("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name='merchant_association_memberships'").get(),
    ).toEqual({ count: 0 });

    applyMigration(db, "0005_merchant_association_pool.sql");

    expect(
      db.query(
        "SELECT merchant_id,status,policy_version FROM merchant_association_memberships ORDER BY merchant_id",
      ).all(),
    ).toEqual([
      { merchant_id: "legacy-merchant-a", status: "active", policy_version: "association-v1" },
      { merchant_id: "legacy-merchant-b", status: "active", policy_version: "association-v1" },
    ]);

    insertUser(db, "new-merchant-after-migration", "merchant");
    insertUser(db, "new-customer-after-migration", "customer");

    expect(
      db.query(
        "SELECT merchant_id FROM merchant_association_memberships ORDER BY merchant_id",
      ).all(),
    ).toEqual([
      { merchant_id: "legacy-merchant-a" },
      { merchant_id: "legacy-merchant-b" },
      { merchant_id: "new-merchant-after-migration" },
    ]);
  } finally {
    db.close();
  }
});


test("0071 adds a compatibility TAHAWY field to populated legacy referral rewards without rewriting their entitlement", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  try {
    const migrationNames = readdirSync(migrationDirectory)
      .filter((name) => /^\d+_.*\.sql$/.test(name))
      .sort();

    for (const name of migrationNames) {
      if (name >= "0071_referral_tree_reward_tahawy.sql") break;
      applyMigration(db, name);
    }

    insertUser(db, "legacy-referral-beneficiary", "merchant");
    insertUser(db, "legacy-referral-child", "customer");

    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,?)",
    ).run("legacy-referral-product", "legacy-referral-beneficiary", "Legacy referral product", 10000, 5, "active");

    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         customer_user_id)
      VALUES
        ('legacy-referral-order','legacy-referral-product','legacy-referral-beneficiary',
         'Legacy referral buyer','01000000000','Legacy referral address',
         1,10000,10000,10000,'EGP','accepted','legacy-referral-child')
    `).run();

    db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,
         referral_tree_share_minor,transaction_referral_share_minor)
      VALUES
        ('legacy-referral-allocation','legacy-referral-order','legacy-referral-key','EGP',
         10000,250,125,100,25,'commission-split-v2-50-20-20-10',50,50)
    `).run();

    db.query(`
      INSERT INTO referral_tree_rewards
        (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
         amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status)
      VALUES
        ('legacy-referral-reward','legacy-referral-allocation','legacy-referral-order',
         'legacy-referral-beneficiary','legacy-referral-child',1,5,'EGP',
         'commission-split-v2-50-20-20-10',
         '{"path":["legacy-referral-beneficiary","legacy-referral-child"]}',
         '{"source":"verified-registration-tree-fixture"}','held')
    `).run();

    expect(db.query("PRAGMA table_info(referral_tree_rewards)").all()).not.toContainEqual(
      expect.objectContaining({ name: "amount_tahawy" }),
    );

    applyMigration(db, "0071_referral_tree_reward_tahawy.sql");

    expect(db.query(`
      SELECT id,allocation_id,order_id,beneficiary_user_id,child_user_id,
             depth_from_root,amount_minor,currency,rule_version,
             ancestry_snapshot,attribution_evidence,status,amount_tahawy
      FROM referral_tree_rewards WHERE id='legacy-referral-reward'
    `).get()).toEqual({
      id: "legacy-referral-reward",
      allocation_id: "legacy-referral-allocation",
      order_id: "legacy-referral-order",
      beneficiary_user_id: "legacy-referral-beneficiary",
      child_user_id: "legacy-referral-child",
      depth_from_root: 1,
      amount_minor: 5,
      currency: "EGP",
      rule_version: "commission-split-v2-50-20-20-10",
      ancestry_snapshot: '{"path":["legacy-referral-beneficiary","legacy-referral-child"]}',
      attribution_evidence: '{"source":"verified-registration-tree-fixture"}',
      status: "held",
      amount_tahawy: "0",
    });

    expect(() => db.query(
      "UPDATE referral_tree_rewards SET amount_tahawy='1' WHERE id='legacy-referral-reward'",
    ).run()).toThrow("referral tree TAHAWY entitlement is immutable");

    expect(db.query(
      "SELECT amount_tahawy FROM referral_tree_rewards WHERE id='legacy-referral-reward'",
    ).get()).toEqual({ amount_tahawy: "0" });

    // Seed a separate legacy referral reserve before the migration tail so
    // migration 0123 must preserve and expose its original held balance.
    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status)
      VALUES
        ('legacy-reserve-order','legacy-referral-product','legacy-referral-beneficiary',
         'Legacy reserve buyer','01000000001','Legacy reserve address',
         1,10000,10000,10000,'EGP','accepted')
    `).run();
    db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,
         referral_tree_share_minor,transaction_referral_share_minor)
      VALUES
        ('legacy-reserve-allocation','legacy-reserve-order','legacy-reserve-key','EGP',
         10000,250,125,100,25,'commission-split-v2-50-20-20-10',50,50)
    `).run();
    db.query(`
      INSERT INTO commission_reserves
        (id,allocation_id,bucket_key,amount_minor,reason,status)
      VALUES
        ('legacy-referral-reserve','legacy-reserve-allocation','referral',4,'held_for_review','reserved')
    `).run();

    // Carry this populated pre-tail database through every remaining migration.
    for (const name of migrationNames) {
      if (name > "0071_referral_tree_reward_tahawy.sql") applyMigration(db, name);
    }

    expect(db.query(`
      SELECT id,allocation_id,order_id,beneficiary_user_id,child_user_id,
             depth_from_root,amount_minor,currency,source_minor_digits,rule_version,status,amount_tahawy
      FROM referral_tree_rewards WHERE id='legacy-referral-reward'
    `).get()).toEqual({
      id: "legacy-referral-reward",
      allocation_id: "legacy-referral-allocation",
      order_id: "legacy-referral-order",
      beneficiary_user_id: "legacy-referral-beneficiary",
      child_user_id: "legacy-referral-child",
      depth_from_root: 1,
      amount_minor: 5,
      currency: "EGP",
      source_minor_digits: null,
      rule_version: "commission-split-v2-50-20-20-10",
      status: "held",
      amount_tahawy: "0",
    });

    expect(db.query(
      "SELECT id,order_id,currency,gross_minor,commission_minor,rule_version FROM commission_allocations WHERE id='legacy-referral-allocation'",
    ).get()).toEqual({
      id: "legacy-referral-allocation",
      order_id: "legacy-referral-order",
      currency: "EGP",
      gross_minor: 10000,
      commission_minor: 250,
      rule_version: "commission-split-v2-50-20-20-10",
    });
    expect(db.query(
      "SELECT id,allocation_id,bucket_key,amount_minor,reason,status FROM commission_reserves WHERE id='legacy-referral-reserve'",
    ).get()).toEqual({
      id: "legacy-referral-reserve",
      allocation_id: "legacy-reserve-allocation",
      bucket_key: "referral",
      amount_minor: 4,
      reason: "held_for_review",
      status: "reserved",
    });
    expect(db.query(
      "SELECT reserve_id,gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='legacy-referral-reserve'",
    ).get()).toEqual({
      reserve_id: "legacy-referral-reserve",
      gross_minor: 4,
      consumed_minor: 0,
      pending_minor: 0,
    });

    expect(db.query(
      "SELECT id,unit_price_minor,total_minor,currency,status FROM orders WHERE id='legacy-referral-order'",
    ).get()).toEqual({
      id: "legacy-referral-order",
      unit_price_minor: 10000,
      total_minor: 10000,
      currency: "EGP",
      status: "accepted",
    });

    expect(db.query(
      "SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name='tahawy_aggregation_book_entries'",
    ).get()).toEqual({ count: 1 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM sqlite_master WHERE type='trigger' AND name='trg_tahawy_aggregation_facts_immutable'",
    ).get()).toEqual({ count: 1 });

    // Exercise the current claim/reversal contract against a new held source
    // on the migrated schema, without converting or paying any value.
    insertUser(db, "claimable-referral-beneficiary", "merchant");
    insertUser(db, "claimable-referral-child", "customer");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='legacy-referral-order'").run();
    db.query(`
      INSERT INTO referral_tree_rewards
        (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
         amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status,amount_tahawy)
      VALUES
        ('claimable-referral-reward','legacy-referral-allocation','legacy-referral-order',
         'claimable-referral-beneficiary','claimable-referral-child',1,1,'EGP',
         'commission-split-v2-50-20-20-10',
         '{"path":["claimable-referral-beneficiary","claimable-referral-child"]}',
         '{"source":"migration-tail-claim-contract-fixture"}','held','1')
    `).run();

    const claim = {
      id: "claimable-referral-claim",
      account_user_id: "claimable-referral-beneficiary",
      entry_kind: "claim" as const,
      route_choice: "swenetr_threshold",
      source_entitlement_type: "referral_tree_reward",
      source_entitlement_id: "claimable-referral-reward",
      amount_tahawy: "1",
      source_amount_minor: "1",
      source_currency: "EGP",
      source_minor_digits: 2,
      choice_confirmed_at: "2026-11-09T17:00:00.000Z",
      choice_policy_version: "migration-tail-fixture-v1",
      idempotency_key: "claimable-referral-claim-key",
    };
    const insertAggregationEntry = (entry: {
      id: string;
      account_user_id: string;
      entry_kind: "claim" | "reversal";
      route_choice: string;
      source_entitlement_type: string;
      source_entitlement_id: string;
      amount_tahawy: string;
      source_amount_minor: string;
      source_currency: string;
      source_minor_digits: number;
      choice_confirmed_at: string;
      choice_policy_version: string;
      idempotency_key: string;
      compensates_entry_id?: string;
    }) => db.query(`
      INSERT INTO tahawy_aggregation_book_entries
        (id,account_user_id,entry_kind,route_choice,source_entitlement_type,
         source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,
         source_minor_digits,choice_confirmed_at,choice_policy_version,
         idempotency_key,compensates_entry_id)
      VALUES
        (@id,@account_user_id,@entry_kind,@route_choice,@source_entitlement_type,
         @source_entitlement_id,@amount_tahawy,@source_amount_minor,@source_currency,
         @source_minor_digits,@choice_confirmed_at,@choice_policy_version,
         @idempotency_key,@compensates_entry_id)
    `).run({ ...entry, compensates_entry_id: entry.compensates_entry_id ?? null });

    insertAggregationEntry(claim);

    const referralTreeTerminalGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_referral_tree_reward_no_unreviewed_terminal_update'",
    ).get() as { sql: string } | undefined;
    expect(referralTreeTerminalGuard?.sql).toContain("NEW.status IN ('cancelled','reversed')");

    expect(() => db.query(
      "UPDATE referral_tree_rewards SET status='cancelled' WHERE id='claimable-referral-reward'",
    ).run()).toThrow("referral tree rewards cannot be cancelled or reversed before reviewed compensation controls exist");
    expect(db.query(
      "SELECT status FROM referral_tree_rewards WHERE id='claimable-referral-reward'",
    ).get()).toEqual({ status: "held" });

    expect(() => insertAggregationEntry({
      ...claim,
      id: "claimable-referral-bad-reversal",
      entry_kind: "reversal",
      amount_tahawy: "2",
      idempotency_key: "claimable-referral-bad-reversal-key",
      compensates_entry_id: claim.id,
    })).toThrow("TAHAWY aggregation reversal must exactly compensate its original claim");

    insertAggregationEntry({
      ...claim,
      id: "claimable-referral-reversal",
      entry_kind: "reversal",
      idempotency_key: "claimable-referral-reversal-key",
      compensates_entry_id: claim.id,
    });

    // Exact TAHAWY claim compensation is necessary for the legacy 0079
    // contract, but it is not sufficient to reverse the underlying reward.
    // Migration 0160 keeps the source held until a reviewed production
    // compensation writer and its authorization/readback controls exist.
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET status='cancelled' WHERE id='claimable-referral-reward'",
    ).run()).toThrow("referral tree rewards cannot be cancelled or reversed before reviewed compensation controls exist");
    expect(db.query(
      "SELECT status FROM referral_tree_rewards WHERE id='claimable-referral-reward'",
    ).get()).toEqual({ status: "held" });

    expect(() => db.query(
      "UPDATE tahawy_aggregation_book_entries SET amount_tahawy='2' WHERE id='claimable-referral-claim'",
    ).run()).toThrow("TAHAWY aggregation book entries are immutable");
    expect(() => db.query(
      "DELETE FROM tahawy_aggregation_book_entries WHERE id='claimable-referral-claim'",
    ).run()).toThrow("TAHAWY aggregation book entries cannot be deleted");

    expect(db.query(`
      SELECT entry_kind,amount_tahawy,source_amount_minor,source_currency,source_minor_digits
      FROM tahawy_aggregation_book_entries
      WHERE source_entitlement_id='claimable-referral-reward'
      ORDER BY entry_kind
    `).all()).toEqual([
      { entry_kind: "claim", amount_tahawy: "1", source_amount_minor: "1", source_currency: "EGP", source_minor_digits: 2 },
      { entry_kind: "reversal", amount_tahawy: "1", source_amount_minor: "1", source_currency: "EGP", source_minor_digits: 2 },
    ]);
  } finally {
    db.close();
  }
});



test("0078 preserves a populated Association minor-unit reward and TAHAWY claim through the remaining migration tail", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  try {
    const migrationNames = readdirSync(migrationDirectory)
      .filter((name) => /^\d+_.*\.sql$/.test(name))
      .sort();

    for (const name of migrationNames) {
      if (name > "0078_association_tahawy_aggregate_pool_cap.sql") break;
      applyMigration(db, name);
    }

    insertUser(db, "association-history-customer", "customer");
    insertUser(db, "association-history-seller", "merchant");
    insertUser(db, "association-history-recipient", "merchant");

    db.query(\`
      INSERT INTO canonical_product_identities
        (id,brand,model,condition,canonical_key,verification_status,verified_at)
      VALUES
        ('association-history-canonical','Test','Association history','new',
         'association-history-canonical-key','verified','2026-11-01T00:00:00Z')
    \`).run();

    db.query(\`
      INSERT INTO products
        (id,owner_id,title,price_minor,currency,stock,canonical_product_id)
      VALUES
        ('association-history-sold-product','association-history-seller','Sold product',
         10000,'EGP',10,'association-history-canonical'),
        ('association-history-recipient-product','association-history-recipient','Matching product',
         10000,'EGP',10,'association-history-canonical')
    \`).run();

    db.query(\`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         canonical_product_id)
      VALUES
        ('association-history-order','association-history-sold-product',
         'association-history-seller','Association history buyer','01000000002',
         'Association history address',1,10000,10000,10000,'EGP','fulfilled',
         'association-history-canonical')
    \`).run();

    db.query(\`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,
         referral_tree_share_minor,transaction_referral_share_minor,
         commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,
         transaction_referral_share_tahawy,association_share_tahawy,
         tahawy_rule_version,rule_version)
      VALUES
        ('association-history-allocation','association-history-order',
         'association-history-allocation-key','EGP',10000,250,125,100,25,50,50,
         '25000','12500','5000','5000','2500','tahawy-v1',
         'commission-split-v2-50-20-20-10')
    \`).run();

    for (let index = 1; index <= 3; index += 1) {
      const orderId = \`association-history-recipient-sale-\${index}\`;
      db.query(\`
        INSERT INTO orders
          (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
           quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
           canonical_product_id)
        VALUES
          (?, 'association-history-recipient-product','association-history-recipient',
           ?, '01000000003','Association history address',1,10000,10000,10000,
           'EGP','fulfilled','association-history-canonical')
      \`).run(orderId, \`Association history customer \${index}\`);
      db.query(\`
        INSERT INTO commission_allocations
          (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
           project_share_minor,referral_share_minor,association_pool_minor)
        VALUES (?, ?, ?, 'EGP',10000,250,125,100,25)
      \`).run(\`association-history-sale-allocation-\${index}\`,orderId,
        \`association-history-sale-key-\${index}\`);
    }

    db.query(\`
      INSERT INTO association_pool_rewards
        (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,
         currency,status,eligibility_snapshot)
      VALUES
        ('association-history-minor-reward','association-history-allocation',
         'association-history-order','association-history-recipient',
         'association-history-recipient-product',1,'EGP','held',
         'verified-canonical-product-and-three-sales')
    \`).run();

    db.query(\`
      INSERT INTO association_reward_tahawy
        (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,
         currency,rule_version,eligibility_snapshot,status)
      VALUES
        ('association-history-tahawy-reward','association-history-allocation',
         'association-history-order','association-history-recipient',
         'association-history-recipient-product','400','EGP',
         'commission-split-v2-50-20-20-10',
         'verified-canonical-product-and-three-sales','held')
    \`).run();

    // Seed immutable FX and gold-reference evidence before the migration tail.
    db.query(\`
      INSERT INTO exchange_rate_snapshots
        (id,source_currency,target_currency,rate_scaled,rate_source,source_reference,effective_at,captured_at)
      VALUES
        ('association-history-fx','EGP','USD',2000000,'fixture-fx','fixture-rate-reference',
         '2026-11-01T00:00:00.000Z','2026-11-01T00:01:00.000Z')
    \`).run();
    db.query(\`
      INSERT INTO currency_conversions
        (id,rate_snapshot_id,purpose,reference_type,reference_id,source_amount_minor,
         source_currency,target_amount_minor,target_currency,source_minor_digits,
         target_minor_digits,rounding_rule,conversion_rule_version)
      VALUES
        ('association-history-fx-conversion','association-history-fx','reporting',
         'test_fixture','association-history','100','EGP','2','USD',2,2,'half_up','fx-minor-units-v1')
    \`).run();
    db.query(\`
      INSERT INTO gold_reference_price_snapshots
        (id,currency,minor_digits,price_minor_per_gram_scaled,rate_source,source_reference,effective_at,captured_at)
      VALUES
        ('association-history-gold-egp','EGP',2,30000000000,'fixture-gold','gold-egp-reference',
         '2026-11-01T00:00:00.000Z','2026-11-01T00:01:00.000Z'),
        ('association-history-gold-usd','USD',2,600000000,'fixture-gold','gold-usd-reference',
         '2026-11-01T00:00:00.000Z','2026-11-01T00:01:00.000Z')
    \`).run();
    db.query(\`
      INSERT INTO gold_reference_conversions
        (id,source_price_snapshot_id,target_price_snapshot_id,purpose,reference_type,reference_id,
         source_amount_minor,source_currency,target_amount_minor,target_currency,rounding_rule,conversion_rule_version)
      VALUES
        ('association-history-gold-conversion','association-history-gold-egp',
         'association-history-gold-usd','comparison','test_fixture','association-history',
         100,'EGP',2,'USD','half_up','fx-gold-reference-v1')
    \`).run();

    db.query(\`
      INSERT INTO tahawy_aggregation_book_entries
        (id,account_user_id,entry_kind,route_choice,source_entitlement_type,
         source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,
         source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,
         source_fx_rate_source,source_fx_effective_at,source_fx_context,
         choice_confirmed_at,choice_policy_version,idempotency_key)
      VALUES
        ('association-history-claim','association-history-recipient','claim',
         'swenetr_threshold','association_reward_tahawy',
         'association-history-tahawy-reward','400','1','EGP',2,
         'association-history-fx','fx-v1','fixture-fx','2026-11-01T00:00:00.000Z',
         'association-history-claim-fx','2026-11-01T12:00:00.000Z',
         'association-history-policy-v1','association-history-claim-key')
    \`).run();


    // Preserve one-sided historical projections independently. These are seeded
    // before the migration tail; no counterpart is inferred or fabricated.
    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         canonical_product_id)
      VALUES
        ('association-minor-only-order','association-history-sold-product',
         'association-history-seller','Minor-only history buyer','01000000004',
         'Association history address',1,10000,10000,10000,'EGP','fulfilled',
         'association-history-canonical'),
        ('association-tahawy-only-order','association-history-sold-product',
         'association-history-seller','TAHAWY-only history buyer','01000000005',
         'Association history address',1,10000,10000,10000,'EGP','fulfilled',
         'association-history-canonical')
    `).run();

    db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,
         referral_tree_share_minor,transaction_referral_share_minor,
         commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,
         transaction_referral_share_tahawy,association_share_tahawy,
         tahawy_rule_version,rule_version)
      VALUES
        ('association-minor-only-allocation','association-minor-only-order',
         'association-minor-only-key','EGP',10000,250,125,100,25,50,50,
         '25000','12500','5000','5000','2500','tahawy-v1',
         'commission-split-v2-50-20-20-10'),
        ('association-tahawy-only-allocation','association-tahawy-only-order',
         'association-tahawy-only-key','EGP',10000,250,125,100,25,50,50,
         '25000','12500','5000','5000','2500','tahawy-v1',
         'commission-split-v2-50-20-20-10')
    `).run();

    db.query(`
      INSERT INTO association_pool_rewards
        (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,
         currency,status,eligibility_snapshot)
      VALUES
        ('association-minor-only-reward','association-minor-only-allocation',
         'association-minor-only-order','association-history-recipient',
         'association-history-recipient-product',1,'EGP','held',
         'legacy-minor-only-no-tahawy-counterpart')
    `).run();

    db.query(`
      INSERT INTO association_reward_tahawy
        (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,
         currency,rule_version,eligibility_snapshot,status)
      VALUES
        ('association-tahawy-only-reward','association-tahawy-only-allocation',
         'association-tahawy-only-order','association-history-recipient',
         'association-history-recipient-product','400','EGP',
         'commission-split-v2-50-20-20-10',
         'legacy-tahawy-only-no-minor-counterpart','held')
    `).run();

    // The Association entitlement and its account-holder claim now exist before
    // the remaining numbered migration tail is applied.
    for (const name of migrationNames) {
      if (name > "0078_association_tahawy_aggregate_pool_cap.sql") applyMigration(db, name);
    }

    // The full historical tail must preserve the current 2.5% allocation facts
    // while applying only the documented EGP precision snapshots. Legacy reward
    // precision remains unknown because its source-time exponent was not stored.
    expect(db.query(
      "SELECT commission_basis_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version FROM commission_allocations WHERE id='association-history-allocation'",
    ).get()).toEqual({
      commission_basis_minor: 10000,
      commission_minor: 250,
      project_share_minor: 125,
      referral_share_minor: 100,
      association_pool_minor: 25,
      referral_tree_share_minor: 50,
      transaction_referral_share_minor: 50,
      rule_version: "commission-split-v2-50-20-20-10",
    });
    expect(db.query(
      "SELECT currency_minor_digits FROM products WHERE id='association-history-sold-product'",
    ).get()).toEqual({ currency_minor_digits: 2 });
    expect(db.query(
      "SELECT currency_minor_digits FROM orders WHERE id='association-history-order'",
    ).get()).toEqual({ currency_minor_digits: 2 });
    expect(db.query(
      "SELECT source_minor_digits FROM association_pool_rewards WHERE id='association-history-minor-reward'",
    ).get()).toEqual({ source_minor_digits: null });
    expect(db.query(
      "SELECT source_minor_digits FROM association_reward_tahawy WHERE id='association-history-tahawy-reward'",
    ).get()).toEqual({ source_minor_digits: null });
    expect(db.query(
      "SELECT source_currency,source_minor_digits FROM tahawy_aggregation_book_entries WHERE id='association-history-claim'",
    ).get()).toEqual({ source_currency: "EGP", source_minor_digits: 2 });
    expect(db.query(
      "SELECT id,source_currency,target_currency,rate_scaled,effective_at FROM exchange_rate_snapshots WHERE id='association-history-fx'",
    ).get()).toEqual({ id: "association-history-fx", source_currency: "EGP", target_currency: "USD", rate_scaled: 2000000, effective_at: "2026-11-01T00:00:00.000Z" });
    expect(db.query(
      "SELECT id,source_currency,target_currency,source_minor_digits,target_minor_digits,conversion_rule_version FROM currency_conversions WHERE id='association-history-fx-conversion'",
    ).get()).toEqual({ id: "association-history-fx-conversion", source_currency: "EGP", target_currency: "USD", source_minor_digits: 2, target_minor_digits: 2, conversion_rule_version: "fx-v1" });
    expect(db.query(
      "SELECT id,currency,minor_digits,price_minor_per_gram_scaled FROM gold_reference_price_snapshots WHERE id='association-history-gold-egp'",
    ).get()).toEqual({ id: "association-history-gold-egp", currency: "EGP", minor_digits: 2, price_minor_per_gram_scaled: 30000000000 });
    expect(db.query(
      "SELECT id,source_currency,target_currency,conversion_rule_version FROM gold_reference_conversions WHERE id='association-history-gold-conversion'",
    ).get()).toEqual({ id: "association-history-gold-conversion", source_currency: "EGP", target_currency: "USD", conversion_rule_version: "fx-gold-reference-v1" });
    expect(db.query(
      "SELECT source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context FROM tahawy_aggregation_book_entries WHERE id='association-history-claim'",
    ).get()).toEqual({ source_fx_snapshot_id: "association-history-fx", source_fx_rule_version: "fx-v1", source_fx_rate_source: "fixture-fx", source_fx_effective_at: "2026-11-01T00:00:00.000Z", source_fx_context: "association-history-claim-fx" });

    expect(db.query(\`
      SELECT id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,
             currency,status,eligibility_snapshot
      FROM association_pool_rewards WHERE id='association-history-minor-reward'
    \`).get()).toEqual({
      id: "association-history-minor-reward",
      allocation_id: "association-history-allocation",
      order_id: "association-history-order",
      merchant_id: "association-history-recipient",
      matched_product_id: "association-history-recipient-product",
      amount_minor: 1,
      currency: "EGP",
      status: "held",
      eligibility_snapshot: "verified-canonical-product-and-three-sales",
    });

    expect(db.query(\`
      SELECT id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,
             currency,rule_version,eligibility_snapshot,status
      FROM association_reward_tahawy WHERE id='association-history-tahawy-reward'
    \`).get()).toEqual({
      id: "association-history-tahawy-reward",
      allocation_id: "association-history-allocation",
      order_id: "association-history-order",
      merchant_id: "association-history-recipient",
      matched_product_id: "association-history-recipient-product",
      amount_tahawy: "400",
      currency: "EGP",
      rule_version: "commission-split-v2-50-20-20-10",
      eligibility_snapshot: "verified-canonical-product-and-three-sales",
      status: "held",
    });

    expect(db.query(\`
      SELECT id,account_user_id,entry_kind,source_entitlement_type,
             source_entitlement_id,amount_tahawy,source_amount_minor,
             source_currency,source_minor_digits,choice_policy_version
      FROM tahawy_aggregation_book_entries WHERE id='association-history-claim'
    \`).get()).toEqual({
      id: "association-history-claim",
      account_user_id: "association-history-recipient",
      entry_kind: "claim",
      source_entitlement_type: "association_reward_tahawy",
      source_entitlement_id: "association-history-tahawy-reward",
      amount_tahawy: "400",
      source_amount_minor: "1",
      source_currency: "EGP",
      source_minor_digits: 2,
      choice_policy_version: "association-history-policy-v1",
    });


    expect(db.query(`
      SELECT id,allocation_id,order_id,merchant_id,matched_product_id,
             amount_minor,currency,status,eligibility_snapshot
      FROM association_pool_rewards WHERE id='association-minor-only-reward'
    `).get()).toEqual({
      id: "association-minor-only-reward",
      allocation_id: "association-minor-only-allocation",
      order_id: "association-minor-only-order",
      merchant_id: "association-history-recipient",
      matched_product_id: "association-history-recipient-product",
      amount_minor: 1,
      currency: "EGP",
      status: "held",
      eligibility_snapshot: "legacy-minor-only-no-tahawy-counterpart",
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_reward_tahawy WHERE allocation_id='association-minor-only-allocation'",
    ).get()).toEqual({ count: 0 });

    expect(db.query(`
      SELECT id,allocation_id,order_id,merchant_id,matched_product_id,
             amount_tahawy,currency,rule_version,eligibility_snapshot,status
      FROM association_reward_tahawy WHERE id='association-tahawy-only-reward'
    `).get()).toEqual({
      id: "association-tahawy-only-reward",
      allocation_id: "association-tahawy-only-allocation",
      order_id: "association-tahawy-only-order",
      merchant_id: "association-history-recipient",
      matched_product_id: "association-history-recipient-product",
      amount_tahawy: "400",
      currency: "EGP",
      rule_version: "commission-split-v2-50-20-20-10",
      eligibility_snapshot: "legacy-tahawy-only-no-minor-counterpart",
      status: "held",
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE allocation_id='association-tahawy-only-allocation'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_id='association-tahawy-only-reward'",
    ).get()).toEqual({ count: 0 });

    // Migration 0119 must continue rejecting a new claim without its exact
    // minor-unit source projection; preservation does not imply claimability.
    expect(() => db.query(`
      INSERT INTO tahawy_aggregation_book_entries
        (id,account_user_id,entry_kind,route_choice,source_entitlement_type,
         source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,
         source_minor_digits,choice_confirmed_at,choice_policy_version,idempotency_key)
      VALUES
        ('association-tahawy-only-new-claim','association-history-recipient','claim',
         'swenetr_threshold','association_reward_tahawy',
         'association-tahawy-only-reward','400','1','EGP',2,
         '2026-11-09T12:00:00.000Z','association-history-policy-v1',
         'association-tahawy-only-new-claim-key')
    `).run()).toThrow();

    expect(() => db.query(\`
      INSERT INTO tahawy_aggregation_book_entries
        (id,account_user_id,entry_kind,route_choice,source_entitlement_type,
         source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,
         source_minor_digits,choice_confirmed_at,choice_policy_version,idempotency_key)
      VALUES
        ('association-history-duplicate-claim','association-history-recipient','claim',
         'swenetr_threshold','association_reward_tahawy',
         'association-history-tahawy-reward','400','1','EGP',2,
         '2026-11-01T12:01:00.000Z','association-history-policy-v1',
         'association-history-duplicate-claim-key')
    \`).run()).toThrow();

    expect(() => db.query(
      "UPDATE tahawy_aggregation_book_entries SET amount_tahawy='401' WHERE id='association-history-claim'",
    ).run()).toThrow(/immutable/);
    expect(() => db.query(
      "DELETE FROM tahawy_aggregation_book_entries WHERE id='association-history-claim'",
    ).run()).toThrow(/cannot be deleted/);
    expect(() => db.query(
      "UPDATE association_reward_tahawy SET status='reversed' WHERE id='association-history-tahawy-reward'",
    ).run()).toThrow(/paired minor-unit and TAHAWY reconciliation controls/);

    expect(db.query(
      "SELECT status FROM association_reward_tahawy WHERE id='association-history-tahawy-reward'",
    ).get()).toEqual({ status: "held" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_id='association-history-tahawy-reward'",
    ).get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});


test("0184 snapshots EGP product precision into new and legacy orders and fails closed for unknown currencies", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  try {
    const migrationNames = readdirSync(migrationDirectory)
      .filter((name) => /^\d+_.*\.sql$/.test(name))
      .sort();
    for (const name of migrationNames) {
      if (name >= "0184_product_order_currency_precision_snapshot.sql") break;
      applyMigration(db, name);
    }

    insertUser(db, "precision-snapshot-merchant", "merchant");
    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,?)",
    ).run("precision-legacy-product", "precision-snapshot-merchant", "Legacy EGP product", 1234, "EGP", 5, "active");
    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,idempotency_key)
      VALUES
        ('precision-legacy-order','precision-legacy-product','precision-snapshot-merchant',
         'Legacy buyer','01000000000','Legacy address',1,1234,1234,1234,'EGP','accepted',
         'precision-legacy-order-key')
    `).run();
    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,?)",
    ).run("precision-legacy-usd-product", "precision-snapshot-merchant", "Legacy USD product", 100, "USD", 5, "active");
    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,idempotency_key)
      VALUES
        ('precision-legacy-usd-order','precision-legacy-usd-product','precision-snapshot-merchant',
         'Legacy USD buyer','01000000003','Legacy USD address',1,100,100,100,'USD','accepted',
         'precision-legacy-usd-order-key')
    `).run();

    applyMigration(db, "0184_product_order_currency_precision_snapshot.sql");

    expect(db.query(
      "SELECT currency_minor_digits FROM products WHERE id='precision-legacy-product'",
    ).get()).toEqual({ currency_minor_digits: 2 });
    expect(db.query(
      "SELECT currency_minor_digits FROM orders WHERE id='precision-legacy-order'",
    ).get()).toEqual({ currency_minor_digits: 2 });
    expect(db.query(
      "SELECT currency_minor_digits FROM products WHERE id='precision-legacy-usd-product'",
    ).get()).toEqual({ currency_minor_digits: null });
    expect(db.query(
      "SELECT currency_minor_digits FROM orders WHERE id='precision-legacy-usd-order'",
    ).get()).toEqual({ currency_minor_digits: null });

    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,?)",
    ).run("precision-new-product", "precision-snapshot-merchant", "New EGP product", 5678, "EGP", 5, "active");
    expect(db.query(
      "SELECT currency_minor_digits FROM products WHERE id='precision-new-product'",
    ).get()).toEqual({ currency_minor_digits: 2 });

    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,idempotency_key)
      VALUES
        ('precision-new-order','precision-new-product','precision-snapshot-merchant',
         'New buyer','01000000001','New address',1,5678,5678,5678,'EGP','accepted',
         'precision-new-order-key')
    `).run();
    expect(db.query(
      "SELECT currency_minor_digits FROM orders WHERE id='precision-new-order'",
    ).get()).toEqual({ currency_minor_digits: 2 });

    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,?)",
    ).run("precision-unknown-product", "precision-snapshot-merchant", "Unregistered currency product", 100, "USD", 5, "active");
    expect(db.query(
      "SELECT currency_minor_digits FROM products WHERE id='precision-unknown-product'",
    ).get()).toEqual({ currency_minor_digits: null });
    expect(() => db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,idempotency_key)
      VALUES
        ('precision-unknown-order','precision-unknown-product','precision-snapshot-merchant',
         'Unknown currency buyer','01000000002','Unknown currency address',1,100,100,100,'USD','accepted',
         'precision-unknown-order-key')
    `).run()).toThrow();

    expect(() => db.query(
      "UPDATE products SET currency_minor_digits=3 WHERE id='precision-new-product'",
    ).run()).toThrow();
    expect(() => db.query(
      "UPDATE orders SET currency_minor_digits=3 WHERE id='precision-new-order'",
    ).run()).toThrow();
    expect(() => db.query(
      "UPDATE orders SET currency='USD' WHERE id='precision-new-order'",
    ).run()).toThrow();
  } finally {
    db.close();
  }
});
