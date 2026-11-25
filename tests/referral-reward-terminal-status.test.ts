import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

test("vertical and horizontal referral rewards retain payout gates and terminal-state immutability", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY);
      CREATE TABLE referral_tree_rewards (id TEXT PRIMARY KEY, status TEXT NOT NULL);
      CREATE TABLE transaction_referral_rewards (id TEXT PRIMARY KEY, status TEXT NOT NULL);
      CREATE TABLE commission_component_accruals (id TEXT PRIMARY KEY, status TEXT NOT NULL);
      INSERT INTO referral_tree_rewards VALUES
        ('tree-cancelled','held'),('tree-reversed','held'),('tree-payout-gate','held');
      INSERT INTO transaction_referral_rewards VALUES
        ('horizontal-cancelled','held'),('horizontal-reversed','held'),('horizontal-payout-gate','held');
    `);

    const migrationDir = new URL("../migrations/", import.meta.url);
    for (const filename of [
      "0066_referral_tree_foundation_and_payout_gates.sql",
      "0086_referral_and_component_terminal_states_immutable.sql",
      "0253_referral_tree_reward_terminal_status_immutable.sql",
    ]) {
      const sql = readFileSync(new URL(filename, migrationDir), "utf8");
      applyTestMigration(db, filename, sql);
    }

    db.exec("UPDATE referral_tree_rewards SET status='cancelled' WHERE id='tree-cancelled'");
    db.exec("UPDATE referral_tree_rewards SET status='reversed' WHERE id='tree-reversed'");
    db.exec("UPDATE transaction_referral_rewards SET status='cancelled' WHERE id='horizontal-cancelled'");
    db.exec("UPDATE transaction_referral_rewards SET status='reversed' WHERE id='horizontal-reversed'");

    for (const [table, id] of [
      ["referral_tree_rewards", "tree-cancelled"],
      ["referral_tree_rewards", "tree-reversed"],
      ["transaction_referral_rewards", "horizontal-cancelled"],
      ["transaction_referral_rewards", "horizontal-reversed"],
    ] as const) {
      expect(() => db.query(`UPDATE ${table} SET status='held' WHERE id=?`).run(id))
        .toThrow(/terminal status is immutable/);
      const sameTerminalStatus = id.endsWith("cancelled") ? "cancelled" : "reversed";
      expect(() => db.query(`UPDATE ${table} SET status=? WHERE id=?`).run(sameTerminalStatus, id))
        .not.toThrow();
      const alternateTerminal = id.endsWith("cancelled") ? "reversed" : "cancelled";
      expect(() => db.query(`UPDATE ${table} SET status=? WHERE id=?`).run(alternateTerminal, id))
        .toThrow(/terminal status is immutable/);
    }

    for (const [table, id] of [
      ["referral_tree_rewards", "tree-payout-gate"],
      ["transaction_referral_rewards", "horizontal-payout-gate"],
    ] as const) {
      for (const status of ["eligible", "payable", "paid"] as const) {
        expect(() => db.query(`UPDATE ${table} SET status=? WHERE id=?`).run(status, id))
          .toThrow(/payout is disabled/);
      }
    }

    for (const table of ["referral_tree_rewards", "transaction_referral_rewards"] as const) {
      for (const status of ["eligible", "payable", "paid"] as const) {
        expect(() => db.query(`INSERT INTO ${table} (id,status) VALUES (?,?)`).run(`blocked-${table}-${status}`, status))
          .toThrow(/payout is disabled/);
      }
    }

    expect(db.query("SELECT id,status FROM referral_tree_rewards ORDER BY id").all()).toEqual([
      { id: "tree-cancelled", status: "cancelled" },
      { id: "tree-payout-gate", status: "held" },
      { id: "tree-reversed", status: "reversed" },
    ]);
    expect(db.query("SELECT id,status FROM transaction_referral_rewards ORDER BY id").all()).toEqual([
      { id: "horizontal-cancelled", status: "cancelled" },
      { id: "horizontal-payout-gate", status: "held" },
      { id: "horizontal-reversed", status: "reversed" },
    ]);
  } finally {
    db.close();
  }
});
