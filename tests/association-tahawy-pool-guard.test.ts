import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const migrationDirectory = join(import.meta.dir, "../migrations");
const migrationNames = readdirSync(migrationDirectory)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();
let db: Database;

function insertUser(id: string, role: "customer" | "merchant" | "supplier") {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run(id, id, `${id}@example.test`, "hash", "salt", role);
}

function seedFulfilledOrderAndAllocation(fulfillOrder = true, associationShareTahawy = "1000", associationSales = 3) {
  const associationShare = BigInt(associationShareTahawy);
  const commissionTahawy = (associationShare * 10n).toString();
  const projectShareTahawy = (associationShare * 5n).toString();
  const referralTreeShareTahawy = (associationShare * 2n).toString();
  const transactionReferralShareTahawy = (associationShare * 2n).toString();
  insertUser("customer", "customer");
  insertUser("seller", "merchant");
  insertUser("association-merchant", "merchant");

  db.query(`
    INSERT INTO canonical_product_identities (
      id, brand, model, condition, canonical_key, verification_status, verified_at
    ) VALUES ('canonical-product', 'Test', 'Model', 'new', 'test-model-new', 'verified', '2026-10-26T00:00:00Z')
  `).run();

  db.query(`
    INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
    VALUES ('sold-product', 'seller', 'Test Product', 4000, 'EGP', 10, 'canonical-product')
  `).run();
  db.query(`
    INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
    VALUES ('association-product', 'association-merchant', 'Same Test Product', 4000, 'EGP', 10, 'canonical-product')
  `).run();

  db.query(`
    INSERT INTO orders (
      id, product_id, merchant_id, customer_name, customer_phone,
      delivery_address, quantity, unit_price_minor, total_minor, currency,
      status, canonical_product_id
    ) VALUES (
      'association-order', 'sold-product', 'seller', 'Test Customer', '0000000000',
      'Test Address', 1, 4000, 4000, 'EGP', 'accepted', 'canonical-product'
    )
  `).run();

  db.query(`
    INSERT INTO commission_allocations (
      id, order_id, idempotency_key, currency, gross_minor, commission_minor,
      project_share_minor, referral_share_minor, association_pool_minor,
      referral_tree_share_minor, transaction_referral_share_minor,
      commission_tahawy, project_share_tahawy, referral_tree_share_tahawy,
      transaction_referral_share_tahawy, association_share_tahawy,
      tahawy_rule_version, rule_version, commission_rate_basis_points, commission_rate_version
    ) VALUES (
      'association-allocation', 'association-order', 'association-allocation-key',
      'EGP', 4000, 100, 50, 40, 10, 20, 20,
      ?, ?, ?, ?, ?,
      'tahawy-v1', 'commission-split-v2-50-20-20-10', 250, 'commission-rate-v2-250bp'
    )
  `).run(
    commissionTahawy,
    projectShareTahawy,
    referralTreeShareTahawy,
    transactionReferralShareTahawy,
    associationShareTahawy,
  );

  if (fulfillOrder) db.query("UPDATE orders SET status = 'fulfilled' WHERE id = 'association-order'").run();

  // The Association recipient must independently have three completed sales of
  // this exact canonical product. Seed real fulfilled order rows for that guard.
  if (fulfillOrder) {
    for (let index = 1; index <= associationSales; index += 1) {
      const saleOrderId = `association-merchant-sale-${index}`;
      db.query(`
        INSERT INTO orders (
          id, product_id, merchant_id, customer_name, customer_phone,
          delivery_address, quantity, unit_price_minor, total_minor, currency,
          status, canonical_product_id
        ) VALUES (?, 'association-product', 'association-merchant', ?, '0000000000',
          'Test Address', 1, 4000, 4000, 'EGP', 'accepted', 'canonical-product')
      `).run(saleOrderId, `Customer ${index}`);
      db.query(`
        INSERT INTO commission_allocations (
          id, order_id, idempotency_key, currency, gross_minor, commission_minor,
          project_share_minor, referral_share_minor, association_pool_minor,
          referral_tree_share_minor, transaction_referral_share_minor, rule_version,
          commission_rate_basis_points, commission_rate_version
        ) VALUES (?, ?, ?, 'EGP', 4000, 100, 50, 40, 10, 20, 20,
          'commission-split-v2-50-20-20-10', 250, 'commission-rate-v2-250bp')
      `).run(`allocation-${saleOrderId}`, saleOrderId, `commission:${saleOrderId}`);
      db.query("UPDATE orders SET status = 'fulfilled' WHERE id = ?").run(saleOrderId);
    }
  }
}

function seedCompletedSalesForMerchant(merchantId: string, productId: string, prefix: string) {
  for (let index = 1; index <= 3; index += 1) {
    const orderId = `${prefix}-sale-${index}`;
    db.query(`
      INSERT INTO orders (
        id, product_id, merchant_id, customer_name, customer_phone,
        delivery_address, quantity, unit_price_minor, total_minor, currency,
        status, canonical_product_id
      ) VALUES (?, ?, ?, ?, '0000000000', 'Test Address', 1, 4000, 4000,
        'EGP', 'accepted', 'canonical-product')
    `).run(orderId, productId, merchantId, `Customer ${index}`);
    db.query(`
      INSERT INTO commission_allocations (
        id, order_id, idempotency_key, currency, gross_minor, commission_minor,
        project_share_minor, referral_share_minor, association_pool_minor,
        referral_tree_share_minor, transaction_referral_share_minor, rule_version,
        commission_rate_basis_points, commission_rate_version
      ) VALUES (?, ?, ?, 'EGP', 4000, 100, 50, 40, 10, 20, 20,
        'commission-split-v2-50-20-20-10', 250, 'commission-rate-v2-250bp')
    `).run(`allocation-${orderId}`, orderId, `commission:${orderId}`);
    db.query("UPDATE orders SET status = 'fulfilled' WHERE id = ?").run(orderId);
  }
}

function insertAssociationReward(
  amountTahawy: string,
  id = "association-reward",
  status = "held",
  merchantId = "association-merchant",
  productId = "association-product",
) {
  db.query(`
    INSERT INTO association_reward_tahawy (
      id, allocation_id, order_id, merchant_id, matched_product_id,
      amount_tahawy, currency, rule_version, eligibility_snapshot, status
    ) VALUES (
      ?, 'association-allocation', 'association-order', ?, ?,
      ?, 'EGP', 'commission-split-v2-50-20-20-10',
      'verified-product-and-membership', ?
    )
  `).run(id, merchantId, productId, amountTahawy, status);
}

function resetDatabase(associationShareTahawy = "1000", fulfillOrder = true, associationSales = 3) {
  db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of migrationNames) {
    const sql = readFileSync(join(migrationDirectory, name), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }
  seedFulfilledOrderAndAllocation(fulfillOrder, associationShareTahawy, associationSales);
}

beforeEach(() => {
  resetDatabase();
});

afterEach(() => db.close());

describe("TAHAWY Association pool context guard", () => {
  test("rejects both Association ledgers before the recipient has three exact-product fulfilled sales", () => {
    db.close();
    resetDatabase("1000", true, 2);

    expect(() => insertAssociationReward("100", "below-threshold-tahawy-reward")).toThrow(
      /three fulfilled sales of the exact canonical product/,
    );
    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'below-threshold-minor-reward', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', 1, 'EGP', 'held', 'test-snapshot'
      )
    `).run()).toThrow(/three fulfilled sales of the exact canonical product/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 0 });
  });

  test("rejects Association rewards when the exact matching product is out of stock", () => {
    db.query("UPDATE products SET stock = 0 WHERE id = 'association-product'").run();

    expect(() => insertAssociationReward("100", "out-of-stock-tahawy-reward")).toThrow(
      /TAHAWY Association reward requires an active in-stock matching product/,
    );
    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'out-of-stock-minor-reward', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', 1, 'EGP', 'held', 'test-snapshot'
      )
    `).run()).toThrow(/Association reward requires an active in-stock matching product/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 0 });
  });

  test("accepts a reward no greater than the immutable pool", () => {
    insertAssociationReward("1000");
    expect(db.query("SELECT amount_tahawy FROM association_reward_tahawy WHERE id = 'association-reward'").get())
      .toEqual({ amount_tahawy: "1000" });
  });

  test("rejects a single reward larger than the immutable pool", () => {
    expect(() => insertAssociationReward("1001")).toThrow(
      /TAHAWY Association rewards and surplus exceed the allocation pool/,
    );
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
  });

  test("prevents the same merchant from claiming the same allocation pool twice", () => {
    insertAssociationReward("600", "association-reward-first");
    expect(() => insertAssociationReward("400", "association-reward-duplicate")).toThrow();
    expect(db.query(
      "SELECT id, amount_tahawy FROM association_reward_tahawy",
    ).all()).toEqual([{ id: "association-reward-first", amount_tahawy: "600" }]);
  });

  test("rejects aggregate rewards that exceed the pool using exact decimal arithmetic", () => {
    insertAssociationReward("600", "association-reward-first");
    insertUser("merchant-two-association", "merchant");
    db.query(`
      INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
      VALUES ('association-product-2', 'merchant-two-association', 'Another matching product', 10000, 'EGP', 10, 'canonical-product')
    `).run();
    seedCompletedSalesForMerchant("merchant-two-association", "association-product-2", "merchant-two-product-2");

    expect(() => insertAssociationReward(
      "401",
      "association-reward-second",
      "held",
      "merchant-two-association",
      "association-product-2",
    )).toThrow(/TAHAWY Association rewards and surplus exceed the allocation pool/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT amount_tahawy FROM association_reward_tahawy").get())
      .toEqual({ amount_tahawy: "600" });
  });

  test("accepts aggregate rewards exactly equal to the pool", () => {
    insertAssociationReward("600", "association-reward-first");
    insertUser("merchant-two-association", "merchant");
    db.query(`
      INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
      VALUES ('association-product-2', 'merchant-two-association', 'Another matching product', 10000, 'EGP', 10, 'canonical-product')
    `).run();
    seedCompletedSalesForMerchant("merchant-two-association", "association-product-2", "merchant-two-product-2");

    insertAssociationReward(
      "400",
      "association-reward-second",
      "held",
      "merchant-two-association",
      "association-product-2",
    );
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 2 });

    // The aggregate cap must not be bypassable by increasing a reward after insertion.
    expect(() => db.query(
      "UPDATE association_reward_tahawy SET amount_tahawy = '601' WHERE id = 'association-reward-first'",
    ).run()).toThrow(/facts are immutable/);
    expect(db.query(
      "SELECT amount_tahawy FROM association_reward_tahawy WHERE id = 'association-reward-first'",
    ).get()).toEqual({ amount_tahawy: "600" });
  });

  test("uses exact decimal arithmetic for pool totals beyond JavaScript safe integers", () => {
    db.close();
    resetDatabase("10000000000000000000");

    insertAssociationReward("6000000000000000000", "association-large-first");
    insertUser("merchant-two-association", "merchant");
    db.query(`
      INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
      VALUES ('association-product-large-2', 'merchant-two-association', 'Large-pool matching product', 10000, 'EGP', 10, 'canonical-product')
    `).run();
    seedCompletedSalesForMerchant("merchant-two-association", "association-product-large-2", "merchant-two-product-large-2");

    expect(() => insertAssociationReward(
      "4000000000000000001",
      "association-large-second",
      "held",
      "merchant-two-association",
      "association-product-large-2",
    )).toThrow(/TAHAWY Association rewards and surplus exceed the allocation pool/);
    expect(db.query("SELECT amount_tahawy FROM association_reward_tahawy").get())
      .toEqual({ amount_tahawy: "6000000000000000000" });
  });



  test("rejects zero-value Association rewards", () => {
    expect(() => insertAssociationReward("0")).toThrow(
      /TAHAWY Association reward must fit the fulfilled order allocation pool/,
    );
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
  });

  test("rejects non-canonical leading-zero TAHAWY amounts", () => {
    expect(() => insertAssociationReward("01000")).toThrow(
      /TAHAWY Association rewards and surplus exceed the allocation pool/,
    );
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
  });

  test("Association reward source facts cannot be deleted or reassigned", () => {
    insertAssociationReward("400", "association-reward-immutable");
    // Use a real alternate owner so this assertion proves the immutability guard,
    // rather than passing because of a foreign-key failure.
    insertUser("merchant-two-association", "merchant");

    expect(() => db.query(
      "DELETE FROM association_reward_tahawy WHERE id = 'association-reward-immutable'",
    ).run()).toThrow(/cannot be deleted; use reviewed compensating entries/);

    expect(() => db.query(
      "UPDATE association_reward_tahawy SET merchant_id = 'merchant-two-association' WHERE id = 'association-reward-immutable'",
    ).run()).toThrow(/facts are immutable/);

    expect(db.query(
      "SELECT id, allocation_id, order_id, merchant_id, amount_tahawy FROM association_reward_tahawy WHERE id = 'association-reward-immutable'",
    ).get()).toEqual({
      id: "association-reward-immutable",
      allocation_id: "association-allocation",
      order_id: "association-order",
      merchant_id: "association-merchant",
      amount_tahawy: "400",
    });
  });

  test("keeps every Association payout state disabled", () => {
    insertAssociationReward("1000");
    for (const status of ["eligible", "payable", "paid"]) {
      expect(() => db.query(
        "UPDATE association_reward_tahawy SET status = ? WHERE id = 'association-reward'",
      ).run(status)).toThrow();
      expect(db.query("SELECT status FROM association_reward_tahawy WHERE id = 'association-reward'")
        .get()).toEqual({ status: "held" });
      expect(() => insertAssociationReward("1000", `direct-${status}-attempt`, status)).toThrow();
    }
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 1 });
  });

  test("rejects association rewards before order fulfillment", () => {
    db.close();
    resetDatabase("1000", false);
    expect(() => insertAssociationReward("1000")).toThrow(
      /TAHAWY Association reward requires verified same-product eligibility/,
    );
    expect(db.query("SELECT status FROM orders WHERE id = 'association-order'").get())
      .toEqual({ status: "accepted" });
  });
});


describe("TAHAWY Association floor remainder to Budget Surplus", () => {
  test("allows equal floor shares plus exactly the confirmed remainder, and rejects over-allocation", () => {
    resetDatabase("1000", true);
    insertAssociationReward("333", "association-floor-first");
    insertUser("association-merchant-two", "merchant");
    insertUser("association-merchant-three", "merchant");
    db.query(`
      INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
      VALUES ('association-floor-product-2', 'association-merchant-two', 'Second matching product', 10000, 'EGP', 10, 'canonical-product')
    `).run();
    db.query(`
      INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
      VALUES ('association-floor-product-3', 'association-merchant-three', 'Third matching product', 10000, 'EGP', 10, 'canonical-product')
    `).run();
    seedCompletedSalesForMerchant("association-merchant-two", "association-floor-product-2", "association-floor-two");
    seedCompletedSalesForMerchant("association-merchant-three", "association-floor-product-3", "association-floor-three");
    insertAssociationReward("333", "association-floor-second", "held", "association-merchant-two", "association-floor-product-2");
    insertAssociationReward("333", "association-floor-third", "held", "association-merchant-three", "association-floor-product-3");

    db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'association-floor-remainder', 'association-allocation', 'association', '1',
        'EGP', 'fractional_settlement_remainder', 'budget-surplus-tahawy:association-allocation:floor-remainder'
      )
    `).run();

    expect(db.query(`
      SELECT
        (SELECT amount_tahawy FROM association_reward_tahawy WHERE id='association-floor-first') AS first_share,
        (SELECT amount_tahawy FROM association_reward_tahawy WHERE id='association-floor-second') AS second_share,
        (SELECT amount_tahawy FROM association_reward_tahawy WHERE id='association-floor-third') AS third_share,
        (SELECT amount_tahawy FROM budget_surplus_tahawy_entries WHERE id='association-floor-remainder') AS remainder
    `).get()).toEqual({ first_share: "333", second_share: "333", third_share: "333", remainder: "1" });

    expect(() => insertAssociationReward(
      "1", "association-floor-overallocation", "held", "association-merchant-two", "association-floor-product-2",
    )).toThrow(/rewards and surplus exceed the allocation pool/);
    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get()).toEqual({ count: 3 });
    expect(db.query("SELECT amount_tahawy FROM budget_surplus_tahawy_entries WHERE id='association-floor-remainder'").get())
      .toEqual({ amount_tahawy: "1" });
  });
});

describe("Association paired reversal gate", () => {
  test("blocks a first TAHAWY reversal until paired minor-unit and TAHAWY controls exist", () => {
    insertAssociationReward("400", "association-unpaired-reversal");

    expect(() => db.query(
      "UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = 'association-unpaired-reversal'",
    ).run()).toThrow(
      /Association TAHAWY reversal requires paired minor-unit and TAHAWY reconciliation controls/,
    );

    expect(db.query(
      "SELECT status, amount_tahawy FROM association_reward_tahawy WHERE id = 'association-unpaired-reversal'",
    ).get()).toEqual({ status: "held", amount_tahawy: "400" });
  });
});


describe("Association TAHAWY mixed-length decimal aggregation regression (migration 0159)", () => {
  function addSecondEligibleMerchant(merchantId: string, productId: string, prefix: string) {
    insertUser(merchantId, "merchant");
    db.query(`
      INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
      VALUES (?, ?, 'Mixed-length matching product', 10000, 'EGP', 10, 'canonical-product')
    `).run(productId, merchantId);
    seedCompletedSalesForMerchant(merchantId, productId, prefix);
  }

  test("accepts mixed-length reward amounts when carry crosses the shorter operand boundary", () => {
    db.close();
    resetDatabase("1000", true);

    // Lexical IDs force 999 to be accumulated before the shorter amount 1.
    insertAssociationReward("999", "a-large-reward");
    addSecondEligibleMerchant("merchant-mixed-carry", "product-mixed-carry", "mixed-carry");
    insertAssociationReward("1", "z-short-reward", "held", "merchant-mixed-carry", "product-mixed-carry");

    const rows = db.query(
      "SELECT amount_tahawy FROM association_reward_tahawy WHERE allocation_id='association-allocation' ORDER BY id",
    ).all() as Array<{ amount_tahawy: string }>;
    expect(rows.map((row) => row.amount_tahawy)).toEqual(["999", "1"]);
    expect(rows.reduce((sum, row) => sum + BigInt(row.amount_tahawy), 0n)).toBe(1000n);
  });

  test("accepts mixed-length rewards when the shorter accumulated sum precedes the longer operand", () => {
    db.close();
    resetDatabase("1000", true);

    // IDs force the one-digit sum to be accumulated before the three-digit amount.
    // This exercises bounds on the accumulated sum_text, not only on the incoming amount.
    insertAssociationReward("1", "a-short-reward");
    addSecondEligibleMerchant("merchant-short-first", "product-short-first", "short-first");
    insertAssociationReward("999", "z-large-reward", "held", "merchant-short-first", "product-short-first");

    const rows = db.query(
      "SELECT amount_tahawy FROM association_reward_tahawy WHERE allocation_id='association-allocation' ORDER BY id",
    ).all() as Array<{ amount_tahawy: string }>;
    expect(rows.map((row) => row.amount_tahawy)).toEqual(["1", "999"]);
    expect(rows.reduce((sum, row) => sum + BigInt(row.amount_tahawy), 0n)).toBe(1000n);
  });

  test("rejects an over-cap mixed-length sum when the shorter accumulated sum precedes the longer operand", () => {
    db.close();
    resetDatabase("1000", true);

    insertAssociationReward("1", "a-short-reward");
    expect(() => db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'z-large-surplus', 'association-allocation', 'association', '1000',
        'EGP', 'fractional_settlement_remainder', 'short-first-over-cap'
      )
    `).run()).toThrow(/TAHAWY Association rewards and surplus exceed the allocation pool/);

    expect(db.query(
      "SELECT amount_tahawy FROM association_reward_tahawy WHERE id='a-short-reward'",
    ).get()).toEqual({ amount_tahawy: "1" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM budget_surplus_tahawy_entries WHERE id='z-large-surplus'",
    ).get()).toEqual({ count: 0 });
  });

  test("accepts a very large reward plus a one-digit amount without precision loss", () => {
    db.close();
    resetDatabase("10000000000000000000", true);

    insertAssociationReward("9999999999999999999", "a-very-large-reward");
    addSecondEligibleMerchant("merchant-large-plus-one", "product-large-plus-one", "large-plus-one");
    insertAssociationReward("1", "z-one-unit-reward", "held", "merchant-large-plus-one", "product-large-plus-one");

    const rows = db.query(
      "SELECT amount_tahawy FROM association_reward_tahawy WHERE allocation_id='association-allocation' ORDER BY id",
    ).all() as Array<{ amount_tahawy: string }>;
    expect(rows.reduce((sum, row) => sum + BigInt(row.amount_tahawy), 0n))
      .toBe(10000000000000000000n);
  });

  test("accepts mixed-length reward amounts without carry and rejects a one-unit overage", () => {
    db.close();
    resetDatabase("120", true);

    insertAssociationReward("100", "a-hundred-reward");
    addSecondEligibleMerchant("merchant-mixed-no-carry", "product-mixed-no-carry", "mixed-no-carry");
    insertAssociationReward("20", "z-twenty-reward", "held", "merchant-mixed-no-carry", "product-mixed-no-carry");

    addSecondEligibleMerchant("merchant-mixed-overage", "product-mixed-overage", "mixed-overage");
    expect(() => insertAssociationReward(
      "1",
      "zz-over-cap",
      "held",
      "merchant-mixed-overage",
      "product-mixed-overage",
    )).toThrow(/TAHAWY Association rewards and surplus exceed the allocation pool/);
    expect(db.query(
      "SELECT amount_tahawy FROM association_reward_tahawy WHERE allocation_id='association-allocation' ORDER BY id",
    ).all()).toEqual([{ amount_tahawy: "100" }, { amount_tahawy: "20" }]);
  });

  test("accepts mixed-length reward plus exact TAHAWY surplus remainder", () => {
    db.close();
    resetDatabase("1000", true);

    insertAssociationReward("999", "a-large-reward");
    db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'z-short-surplus', 'association-allocation', 'association', '1',
        'EGP', 'fractional_settlement_remainder', 'mixed-length-association-remainder'
      )
    `).run();

    expect(db.query(`
      SELECT
        (SELECT amount_tahawy FROM association_reward_tahawy WHERE id='a-large-reward') AS reward,
        (SELECT amount_tahawy FROM budget_surplus_tahawy_entries WHERE id='z-short-surplus') AS surplus
    `).get()).toEqual({ reward: "999", surplus: "1" });
  });

  test("rejects mixed-length reward plus one-unit-over-cap surplus", () => {
    db.close();
    resetDatabase("1000", true);

    insertAssociationReward("999", "a-large-reward");
    expect(() => db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'z-over-cap-surplus', 'association-allocation', 'association', '2',
        'EGP', 'fractional_settlement_remainder', 'mixed-length-association-over-cap'
      )
    `).run()).toThrow(/TAHAWY Association rewards and surplus exceed the allocation pool/);

    expect(db.query(
      "SELECT amount_tahawy FROM association_reward_tahawy WHERE id='a-large-reward'",
    ).get()).toEqual({ amount_tahawy: "999" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM budget_surplus_tahawy_entries WHERE allocation_id='association-allocation' AND component_key='association'",
    ).get()).toEqual({ count: 0 });
  });
});


test("0164 rejects INSERT OR REPLACE for both Association reward projections", () => {
  db.exec("PRAGMA recursive_triggers = OFF");
  insertAssociationReward("100", "replace-association-tahawy");

  db.query(`INSERT INTO association_pool_rewards (
    id,allocation_id,order_id,merchant_id,matched_product_id,
    amount_minor,currency,status,eligibility_snapshot
  ) VALUES ('replace-association-minor','association-allocation','association-order',
    'association-merchant','association-product',1,'EGP','held','verified-product-and-membership')`).run();

  expect(() => db.query(`INSERT OR REPLACE INTO association_reward_tahawy (
    id,allocation_id,order_id,merchant_id,matched_product_id,
    amount_tahawy,currency,rule_version,eligibility_snapshot,status
  ) SELECT 'association-tahawy-replacement',allocation_id,order_id,merchant_id,
    matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot,status
    FROM association_reward_tahawy WHERE id='replace-association-tahawy'`).run())
    .toThrow(/TAHAWY Association reward identities cannot be replaced/);

  expect(() => db.query(`INSERT OR REPLACE INTO association_reward_tahawy (
    id,allocation_id,order_id,merchant_id,matched_product_id,
    amount_tahawy,currency,rule_version,eligibility_snapshot,status
  ) SELECT id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,
    currency,rule_version,eligibility_snapshot,status
    FROM association_reward_tahawy WHERE id='replace-association-tahawy'`).run())
    .toThrow(/TAHAWY Association reward identities cannot be replaced/);

  expect(() => db.query(`INSERT OR REPLACE INTO association_pool_rewards (
    id,allocation_id,order_id,merchant_id,matched_product_id,
    amount_minor,currency,status,eligibility_snapshot
  ) SELECT 'association-minor-replacement',allocation_id,order_id,merchant_id,
    matched_product_id,amount_minor,currency,status,eligibility_snapshot
    FROM association_pool_rewards WHERE id='replace-association-minor'`).run())
    .toThrow(/Association reward identities cannot be replaced/);

  expect(() => db.query(`INSERT OR REPLACE INTO association_pool_rewards (
    id,allocation_id,order_id,merchant_id,matched_product_id,
    amount_minor,currency,status,eligibility_snapshot
  ) SELECT id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,
    currency,status,eligibility_snapshot
    FROM association_pool_rewards WHERE id='replace-association-minor'`).run())
    .toThrow(/Association reward identities cannot be replaced/);

  expect(db.query("SELECT id,amount_tahawy FROM association_reward_tahawy").all())
    .toEqual([{ id: "replace-association-tahawy", amount_tahawy: "100" }]);
  expect(db.query("SELECT id,amount_minor FROM association_pool_rewards").all())
    .toEqual([{ id: "replace-association-minor", amount_minor: 1 }]);
});


test("0165 rejects INSERT OR REPLACE for exact TAHAWY component accrual and surplus facts", () => {
  db.exec("PRAGMA recursive_triggers = OFF");

  db.query(`INSERT INTO commission_component_accruals (
    id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,idempotency_key
  ) VALUES (
    'association-component-accrual','association-allocation','association-order',
    'association','1000','EGP','commission-split-v2-50-20-20-10','association-component-key'
  )`).run();

  db.query(`INSERT INTO budget_surplus_tahawy_entries (
    id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key
  ) VALUES (
    'association-tahawy-surplus','association-allocation','association','1',
    'EGP','fractional_settlement_remainder','association-tahawy-surplus-key'
  )`).run();

  expect(() => db.query(`INSERT OR REPLACE INTO commission_component_accruals
    SELECT 'component-accrual-replacement',allocation_id,order_id,component_key,
      amount_tahawy,currency,rule_version,idempotency_key,status,created_at
    FROM commission_component_accruals WHERE id='association-component-accrual'`).run())
    .toThrow(/TAHAWY component accrual identities cannot be replaced/);

  expect(() => db.query(`INSERT OR REPLACE INTO commission_component_accruals
    SELECT id,allocation_id,order_id,component_key,amount_tahawy,currency,
      rule_version,idempotency_key,status,created_at
    FROM commission_component_accruals WHERE id='association-component-accrual'`).run())
    .toThrow(/TAHAWY component accrual identities cannot be replaced/);

  expect(() => db.query(`INSERT OR REPLACE INTO budget_surplus_tahawy_entries
    SELECT 'surplus-replacement',allocation_id,component_key,amount_tahawy,currency,
      reason,idempotency_key,created_at
    FROM budget_surplus_tahawy_entries WHERE id='association-tahawy-surplus'`).run())
    .toThrow(/TAHAWY Budget Surplus identities cannot be replaced/);

  expect(() => db.query(`INSERT OR REPLACE INTO budget_surplus_tahawy_entries
    SELECT id,allocation_id,component_key,amount_tahawy,currency,reason,
      idempotency_key,created_at
    FROM budget_surplus_tahawy_entries WHERE id='association-tahawy-surplus'`).run())
    .toThrow(/TAHAWY Budget Surplus identities cannot be replaced/);

  expect(db.query(
    "SELECT id,amount_tahawy,idempotency_key FROM commission_component_accruals WHERE allocation_id='association-allocation'",
  ).all()).toEqual([{
    id: "association-component-accrual",
    amount_tahawy: "1000",
    idempotency_key: "association-component-key",
  }]);

  expect(db.query(
    "SELECT id,amount_tahawy,idempotency_key FROM budget_surplus_tahawy_entries WHERE allocation_id='association-allocation'",
  ).all()).toEqual([{
    id: "association-tahawy-surplus",
    amount_tahawy: "1",
    idempotency_key: "association-tahawy-surplus-key",
  }]);
});


test("0167 rejects INSERT OR REPLACE for Association membership and canonical identity evidence", () => {
  db.exec("PRAGMA recursive_triggers = OFF");

  const membershipBefore = db.query(
    "SELECT merchant_id,status,policy_version,joined_at FROM merchant_association_memberships WHERE merchant_id='association-merchant'",
  ).get();
  expect(membershipBefore).toBeDefined();

  expect(() => db.query(`
    INSERT OR REPLACE INTO merchant_association_memberships
      (merchant_id,status,policy_version,joined_at)
    VALUES ('association-merchant','withdrawn','attacker-policy','2000-01-01T00:00:00Z')
  `).run()).toThrow(/Association membership identities cannot be replaced/);

  expect(db.query(
    "SELECT merchant_id,status,policy_version,joined_at FROM merchant_association_memberships WHERE merchant_id='association-merchant'",
  ).get()).toEqual(membershipBefore);

  const identityBefore = db.query(
    "SELECT id,brand,model,canonical_key,verification_status,verified_at FROM canonical_product_identities WHERE id='canonical-product'",
  ).get();
  expect(identityBefore).toBeDefined();

  // Match the product-creation writer: an existing canonical key is a no-op,
  // not a replacement, even though the identity now has a REPLACE guard.
  db.query(`
    INSERT INTO canonical_product_identities
      (id,brand,model,variant,capacity_spec,memory_spec,color,condition,
       region_version,barcode,canonical_key,verification_status)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,'unverified'
    WHERE NOT EXISTS (
      SELECT 1 FROM canonical_product_identities WHERE canonical_key=?
    )
    ON CONFLICT(canonical_key) DO NOTHING
  `).run(
    "ignored-canonical-id","Test","Model","","","","","new","","",
    "test-model-new","test-model-new",
  );
  expect(db.query(
    "SELECT id,brand,model,canonical_key,verification_status,verified_at FROM canonical_product_identities WHERE id='canonical-product'",
  ).get()).toEqual(identityBefore);
  expect(db.query(
    "SELECT COUNT(*) AS count FROM canonical_product_identities WHERE id='ignored-canonical-id'",
  ).get()).toEqual({ count: 0 });

  expect(() => db.query(`
    INSERT OR REPLACE INTO canonical_product_identities
      (id,brand,model,condition,canonical_key,verification_status,verified_at)
    VALUES ('canonical-product','Forged Brand','Forged Model','new',
      'forged-replacement-key','verified','2000-01-01T00:00:00Z')
  `).run()).toThrow(/canonical product identity records cannot be replaced/);

  expect(() => db.query(`
    INSERT OR REPLACE INTO canonical_product_identities
      (id,brand,model,condition,canonical_key,verification_status)
    VALUES ('replacement-canonical-id','Forged Brand','Forged Model','new',
      'test-model-new','verified')
  `).run()).toThrow(/canonical product identity records cannot be replaced/);

  expect(db.query(
    "SELECT id,brand,model,canonical_key,verification_status,verified_at FROM canonical_product_identities WHERE id='canonical-product'",
  ).get()).toEqual(identityBefore);
  expect(db.query(
    "SELECT COUNT(*) AS count FROM canonical_product_identities WHERE id='replacement-canonical-id'",
  ).get()).toEqual({ count: 0 });
});


describe("Association in-stock guard rejects invalid listing ownership and state", () => {
  test.each([
    ["inactive listing", "UPDATE products SET status = 'inactive' WHERE id = 'association-product'"],
    ["soft-deleted listing", "UPDATE products SET deleted_at = '2026-11-12T00:00:00Z' WHERE id = 'association-product'"],
    ["listing owned by another merchant", "UPDATE products SET owner_id = 'other-merchant' WHERE id = 'association-product'"],
  ])("rejects both ledgers for an otherwise eligible merchant with a %s", (_label, updateSql) => {
    if (updateSql.includes("other-merchant")) insertUser("other-merchant", "merchant");
    db.query(updateSql).run();

    expect(() => insertAssociationReward("100", "invalid-listing-tahawy-reward")).toThrow(
      /TAHAWY Association reward requires an active in-stock matching product/,
    );
    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'invalid-listing-minor-reward', 'association-allocation', 'association-order',
        'association-merchant', 'association-product', 1, 'EGP', 'held', 'test-snapshot'
      )
    `).run()).toThrow(/Association reward requires an active in-stock matching product/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_reward_tahawy").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 0 });
  });
});


describe("Association minor-unit shared-pool conservation", () => {
  beforeEach(() => resetDatabase("1000", true));

  test("counts Budget Surplus and reserves before accepting a new Association reward", () => {
    db.query(`
      INSERT INTO budget_surplus_entries (
        id, allocation_id, bucket_key, amount_minor, currency, reason
      ) VALUES (
        'association-existing-surplus', 'association-allocation',
        'association', 6, 'EGP', 'no_eligible_merchants'
      )
    `).run();

    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'association-over-cap-after-surplus', 'association-allocation',
        'association-order', 'association-merchant', 'association-product',
        5, 'EGP', 'held', 'verified-product-and-membership'
      )
    `).run()).toThrow(/association reward exceeds remaining association pool/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT amount_minor FROM budget_surplus_entries WHERE id='association-existing-surplus'").get())
      .toEqual({ amount_minor: 6 });
  });

  test("counts Association reserves before accepting a new reward", () => {
    db.query(`
      INSERT INTO commission_reserves (
        id, allocation_id, bucket_key, amount_minor, reason, status
      ) VALUES (
        'association-existing-reserve', 'association-allocation',
        'association', 6, 'held_for_review', 'reserved'
      )
    `).run();

    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'association-over-cap-after-reserve', 'association-allocation',
        'association-order', 'association-merchant', 'association-product',
        5, 'EGP', 'held', 'verified-product-and-membership'
      )
    `).run()).toThrow(/association reward exceeds remaining association pool/);

    expect(db.query("SELECT COUNT(*) AS count FROM association_pool_rewards").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT amount_minor FROM commission_reserves WHERE id='association-existing-reserve'").get())
      .toEqual({ amount_minor: 6 });
  });
});


describe("Association reserve reverse-direction pool guards", () => {
  beforeEach(() => resetDatabase("1000", true));

  test("rejects a reserve insert that would overrun already recorded rewards", () => {
    db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'association-existing-minor-reward', 'association-allocation',
        'association-order', 'association-merchant', 'association-product',
        6, 'EGP', 'held', 'verified-product-and-membership'
      )
    `).run();

    expect(() => db.query(`
      INSERT INTO commission_reserves (
        id, allocation_id, bucket_key, amount_minor, reason, status
      ) VALUES (
        'association-over-cap-reserve', 'association-allocation',
        'association', 5, 'held_for_review', 'reserved'
      )
    `).run()).toThrow(/association reserve exceeds remaining association pool/);

    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves WHERE id='association-over-cap-reserve'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT amount_minor FROM association_pool_rewards WHERE id='association-existing-minor-reward'").get())
      .toEqual({ amount_minor: 6 });
  });

  test("rejects a reserve update that would overrun existing rewards and surplus", () => {
    db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'association-existing-minor-reward', 'association-allocation',
        'association-order', 'association-merchant', 'association-product',
        6, 'EGP', 'held', 'verified-product-and-membership'
      )
    `).run();
    db.query(`
      INSERT INTO commission_reserves (
        id, allocation_id, bucket_key, amount_minor, reason, status
      ) VALUES (
        'association-existing-reserve', 'association-allocation',
        'association', 3, 'held_for_review', 'reserved'
      )
    `).run();
    db.query(`
      INSERT INTO budget_surplus_entries (
        id, allocation_id, bucket_key, amount_minor, currency, reason
      ) VALUES (
        'association-existing-surplus', 'association-allocation',
        'association', 1, 'EGP', 'no_eligible_merchants'
      )
    `).run();

    expect(() => db.query(`
      UPDATE commission_reserves SET amount_minor = 5
      WHERE id = 'association-existing-reserve'
    `).run()).toThrow(/association reserve exceeds remaining association pool/);

    expect(db.query("SELECT amount_minor FROM commission_reserves WHERE id='association-existing-reserve'").get())
      .toEqual({ amount_minor: 3 });
    expect(db.query("SELECT amount_minor FROM budget_surplus_entries WHERE id='association-existing-surplus'").get())
      .toEqual({ amount_minor: 1 });
  });
});


describe("Association minor-unit equal split and remainder settlement evidence", () => {
  beforeEach(() => resetDatabase("1000", true));

  function addEligibleMerchant(merchantId: string, productId: string, prefix: string) {
    insertUser(merchantId, "merchant");
    db.query(`
      INSERT INTO products (id, owner_id, title, price_minor, currency, stock, canonical_product_id)
      VALUES (?, ?, 'Exact canonical match', 4000, 'EGP', 10, 'canonical-product')
    `).run(productId, merchantId);
    seedCompletedSalesForMerchant(merchantId, productId, prefix);
  }

  test("conserves an odd minor-unit pool across equal merchant awards and its exact remainder", () => {
    addEligibleMerchant("association-equal-two", "association-equal-product-two", "association-equal-two");
    addEligibleMerchant("association-equal-three", "association-equal-product-three", "association-equal-three");

    for (const [merchantId, productId, amount] of [
      ["association-merchant", "association-product", 3],
      ["association-equal-two", "association-equal-product-two", 3],
      ["association-equal-three", "association-equal-product-three", 3],
    ] as const) {
      db.query(`
        INSERT INTO association_pool_rewards (
          id, allocation_id, order_id, merchant_id, matched_product_id,
          amount_minor, currency, status, eligibility_snapshot
        ) VALUES (?, 'association-allocation', 'association-order', ?, ?, ?, 'EGP',
          'held', 'verified-product-and-membership')
      `).run(`equal-share-${merchantId}`, merchantId, productId, amount);
    }

    db.query(`
      INSERT INTO budget_surplus_entries (
        id, allocation_id, bucket_key, amount_minor, currency, reason, idempotency_key
      ) VALUES (
        'association-equal-remainder', 'association-allocation', 'association',
        1, 'EGP', 'fractional_minor_unit_remainder', 'association-equal-remainder-key'
      )
    `).run();

    expect(db.query(`
      SELECT
        (SELECT SUM(amount_minor) FROM association_pool_rewards WHERE allocation_id='association-allocation') AS rewards,
        (SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id='association-allocation' AND bucket_key='association') AS surplus,
        (SELECT COUNT(DISTINCT merchant_id) FROM association_pool_rewards WHERE allocation_id='association-allocation') AS merchants
    `).get()).toEqual({ rewards: 9, surplus: 1, merchants: 3 });

    expect(() => db.query(`
      INSERT INTO association_pool_rewards (
        id, allocation_id, order_id, merchant_id, matched_product_id,
        amount_minor, currency, status, eligibility_snapshot
      ) VALUES (
        'association-equal-overflow', 'association-allocation', 'association-order',
        'association-equal-two', 'association-equal-product-two', 1, 'EGP',
        'held', 'verified-product-and-membership'
      )
    `).run()).toThrow(/association reward exceeds remaining association pool/);
  });

  test("allows the complete Association pool in Budget Surplus when there are no eligible recipients", () => {
    db.query("UPDATE merchant_association_memberships SET status='suspended' WHERE merchant_id='association-merchant'").run();

    db.query(`
      INSERT INTO budget_surplus_entries (
        id, allocation_id, bucket_key, amount_minor, currency, reason, idempotency_key
      ) VALUES (
        'association-no-recipient-surplus', 'association-allocation', 'association',
        10, 'EGP', 'no_eligible_merchants', 'association-no-recipient-key'
      )
    `).run();

    expect(db.query(`
      SELECT
        (SELECT COALESCE(SUM(amount_minor),0) FROM association_pool_rewards WHERE allocation_id='association-allocation') AS rewards,
        (SELECT COALESCE(SUM(amount_minor),0) FROM commission_reserves WHERE allocation_id='association-allocation' AND bucket_key='association') AS reserves,
        (SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id='association-allocation' AND bucket_key='association') AS surplus
    `).get()).toEqual({ rewards: 0, reserves: 0, surplus: 10 });

    expect(() => db.query(`
      INSERT INTO commission_reserves (id, allocation_id, bucket_key, amount_minor, reason)
      VALUES ('association-no-recipient-overflow', 'association-allocation', 'association', 1, 'held_for_review')
    `).run()).toThrow(/association reserve exceeds remaining association pool/);
  });
});


describe("Association TAHAWY no-recipient surplus conservation", () => {
  beforeEach(() => resetDatabase("1000", true));

  test("records the complete TAHAWY Association component in its separate surplus ledger when no merchant is eligible", () => {
    db.query("UPDATE merchant_association_memberships SET status='suspended' WHERE merchant_id='association-merchant'").run();

    db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'association-no-recipient-tahawy-surplus', 'association-allocation',
        'association', '1000', 'EGP', 'no_eligible_merchants',
        'budget-surplus-tahawy:association-allocation:association-no-eligible-merchants'
      )
    `).run();

    expect(db.query(`
      SELECT
        (SELECT COALESCE(SUM(CAST(amount_tahawy AS INTEGER)),0)
          FROM association_reward_tahawy WHERE allocation_id='association-allocation') AS rewards,
        (SELECT amount_tahawy FROM budget_surplus_tahawy_entries
          WHERE id='association-no-recipient-tahawy-surplus') AS surplus,
        (SELECT COUNT(*) FROM budget_surplus_tahawy_entries
          WHERE allocation_id='association-allocation' AND component_key='association') AS surplus_entries
    `).get()).toEqual({ rewards: 0, surplus: "1000", surplus_entries: 1 });

    expect(() => db.query(`
      INSERT INTO budget_surplus_tahawy_entries (
        id, allocation_id, component_key, amount_tahawy, currency, reason, idempotency_key
      ) VALUES (
        'association-no-recipient-tahawy-overflow', 'association-allocation',
        'association', '1', 'EGP', 'no_eligible_merchants',
        'budget-surplus-tahawy:association-allocation:association-no-eligible-merchants-overflow'
      )
    `).run()).toThrow(/TAHAWY Association rewards and surplus exceed the allocation pool/);

    expect(db.query(`
      SELECT amount_tahawy FROM budget_surplus_tahawy_entries
      WHERE id='association-no-recipient-tahawy-surplus'
    `).get()).toEqual({ amount_tahawy: "1000" });
  });
});
