import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY,
      rule_version TEXT NOT NULL
    );
    CREATE TABLE referral_tree_rewards (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL,
      beneficiary_user_id TEXT NOT NULL,
      child_user_id TEXT NOT NULL,
      depth_from_root INTEGER NOT NULL,
      rule_version TEXT NOT NULL,
      ancestry_snapshot TEXT NOT NULL,
      attribution_evidence TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE transaction_referral_rewards (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL,
      beneficiary_merchant_id TEXT NOT NULL,
      referred_to_merchant_id TEXT NOT NULL,
      rule_version TEXT NOT NULL,
      eligibility_snapshot TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      status TEXT NOT NULL
    );
  `);
  db.query("INSERT INTO commission_allocations VALUES (?,?)").run("v2-allocation", "commission-split-v2-50-20-20-10");
  db.query("INSERT INTO commission_allocations VALUES (?,?)").run("legacy-allocation", "commission-split-v1-50-40-10");
  db.query(`
    INSERT INTO referral_tree_rewards
      (id,allocation_id,beneficiary_user_id,child_user_id,depth_from_root,rule_version,ancestry_snapshot,attribution_evidence,amount_minor,status)
    VALUES ('tree-v2','v2-allocation','ancestor','merchant',0,'registration-tree-v1','snapshot-a','evidence-a',100,'held')
  `).run();
  db.query(`
    INSERT INTO transaction_referral_rewards
      (id,allocation_id,beneficiary_merchant_id,referred_to_merchant_id,rule_version,eligibility_snapshot,amount_minor,status)
    VALUES ('horizontal-v2','v2-allocation','referrer','executor','horizontal-v1','eligibility-a',100,'held')
  `).run();
  db.query(`
    INSERT INTO referral_tree_rewards
      (id,allocation_id,beneficiary_user_id,child_user_id,depth_from_root,rule_version,ancestry_snapshot,attribution_evidence,amount_minor,status)
    VALUES ('tree-legacy','legacy-allocation','old-ancestor','merchant',0,'legacy-tree','legacy-snapshot','legacy-evidence',100,'held')
  `).run();
  db.query(`
    INSERT INTO transaction_referral_rewards
      (id,allocation_id,beneficiary_merchant_id,referred_to_merchant_id,rule_version,eligibility_snapshot,amount_minor,status)
    VALUES ('horizontal-legacy','legacy-allocation','old-referrer','executor','legacy-horizontal','legacy-eligibility',100,'held')
  `).run();
  const migration = readFileSync(
    new URL("../migrations/0249_referral_reward_attribution_facts_immutable.sql", import.meta.url),
    "utf8",
  );
  db.exec(migration);
  return db;
}

test("0249 freezes V2 vertical and horizontal beneficiary/evidence facts", () => {
  const db = createDatabase();
  try {
    const treeMutations = [
      "UPDATE referral_tree_rewards SET id='tree-reassigned' WHERE id='tree-v2'",
      "UPDATE referral_tree_rewards SET beneficiary_user_id='attacker' WHERE id='tree-v2'",
      "UPDATE referral_tree_rewards SET child_user_id='other-child' WHERE id='tree-v2'",
      "UPDATE referral_tree_rewards SET depth_from_root=1 WHERE id='tree-v2'",
      "UPDATE referral_tree_rewards SET rule_version='other-rule' WHERE id='tree-v2'",
      "UPDATE referral_tree_rewards SET ancestry_snapshot='tampered' WHERE id='tree-v2'",
      "UPDATE referral_tree_rewards SET attribution_evidence='tampered' WHERE id='tree-v2'",
    ];
    for (const sql of treeMutations) expect(() => db.exec(sql)).toThrow(/immutable/);

    const horizontalMutations = [
      "UPDATE transaction_referral_rewards SET id='horizontal-reassigned' WHERE id='horizontal-v2'",
      "UPDATE transaction_referral_rewards SET beneficiary_merchant_id='attacker' WHERE id='horizontal-v2'",
      "UPDATE transaction_referral_rewards SET referred_to_merchant_id='other-executor' WHERE id='horizontal-v2'",
      "UPDATE transaction_referral_rewards SET rule_version='other-rule' WHERE id='horizontal-v2'",
      "UPDATE transaction_referral_rewards SET eligibility_snapshot='tampered' WHERE id='horizontal-v2'",
    ];
    for (const sql of horizontalMutations) expect(() => db.exec(sql)).toThrow(/immutable/);

    // Amount/reclassification and lifecycle status are deliberately outside this guard.
    db.exec("UPDATE referral_tree_rewards SET amount_minor=90,status='paid' WHERE id='tree-v2'");
    db.exec("UPDATE transaction_referral_rewards SET amount_minor=90,status='paid' WHERE id='horizontal-v2'");
    expect(db.query("SELECT amount_minor,status FROM referral_tree_rewards WHERE id='tree-v2'").get())
      .toEqual({ amount_minor: 90, status: "paid" });
    expect(db.query("SELECT amount_minor,status FROM transaction_referral_rewards WHERE id='horizontal-v2'").get())
      .toEqual({ amount_minor: 90, status: "paid" });
  } finally {
    db.close();
  }
});

test("0249 catches attribution tampering while reassignment crosses into or out of V2", () => {
  const db = createDatabase();
  try {
    // The new allocation is V2: checking only OLD.allocation_id would miss this mutation.
    expect(() => db.exec(
      "UPDATE referral_tree_rewards SET allocation_id='v2-allocation',beneficiary_user_id='attacker' WHERE id='tree-legacy'",
    )).toThrow(/immutable/);
    expect(() => db.exec(
      "UPDATE transaction_referral_rewards SET allocation_id='v2-allocation',beneficiary_merchant_id='attacker' WHERE id='horizontal-legacy'",
    )).toThrow(/immutable/);

    // The old allocation is V2: moving away from it must not unlock an attribution edit.
    expect(() => db.exec(
      "UPDATE referral_tree_rewards SET allocation_id='legacy-allocation',attribution_evidence='tampered' WHERE id='tree-v2'",
    )).toThrow(/immutable/);
    expect(() => db.exec(
      "UPDATE transaction_referral_rewards SET allocation_id='legacy-allocation',eligibility_snapshot='tampered' WHERE id='horizontal-v2'",
    )).toThrow(/immutable/);
  } finally {
    db.close();
  }
});

test("0249 leaves legacy reward rows outside the V2-only attribution guard", () => {
  const db = createDatabase();
  try {
    db.exec("UPDATE referral_tree_rewards SET beneficiary_user_id='updated-legacy' WHERE id='tree-legacy'");
    db.exec("UPDATE transaction_referral_rewards SET beneficiary_merchant_id='updated-legacy' WHERE id='horizontal-legacy'");
    expect(db.query("SELECT beneficiary_user_id FROM referral_tree_rewards WHERE id='tree-legacy'").get())
      .toEqual({ beneficiary_user_id: "updated-legacy" });
    expect(db.query("SELECT beneficiary_merchant_id FROM transaction_referral_rewards WHERE id='horizontal-legacy'").get())
      .toEqual({ beneficiary_merchant_id: "updated-legacy" });
  } finally {
    db.close();
  }
});
