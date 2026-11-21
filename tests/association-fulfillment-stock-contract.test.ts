import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const source = readFileSync(
  new URL("../src/lib/api/commerce.functions.ts", import.meta.url),
  "utf8",
);

describe("fulfillment Association stock eligibility contract", () => {
  test("candidate discovery excludes inactive, deleted, and out-of-stock listings", () => {
    expect(source).toContain("p.status='active' AND p.deleted_at IS NULL AND p.stock>0");
  });

  test("minor-unit reward insert rechecks stock in both snapshot and insert predicates", () => {
    const start = source.indexOf('INSERT INTO association_pool_rewards');
    const end = source.indexOf("for (const reward of distribution.rewards)", start);
    const statement = source.slice(start, end);
    expect(statement).toContain("p.deleted_at IS NULL AND p.stock>0");
    expect(statement).toContain("p.stock>0 AND c.verification_status='verified'");
  });

  test("TAHAWY reward insert independently rechecks positive stock", () => {
    const start = source.indexOf('INSERT INTO association_reward_tahawy');
    const end = source.indexOf("Send only a mathematically confirmed", start);
    const statement = source.slice(start, end);
    expect(statement).toContain("p.deleted_at IS NULL AND p.stock>0 AND c.verification_status='verified'");
  });

  test("confirmed duplicate adjudication excludes the identity from candidate discovery", () => {
    expect(source).toContain("canonical_product_identity_duplicate_review_queue");
    expect(source).toContain("dq.outcome IN ('duplicate_confirmed','insufficient_evidence')");
    expect(source).toContain("identity.identity_review_hold === 0");
    expect(source).not.toContain("dq.latest_adjudication_id IS NOT NULL AND dq.outcome='duplicate_confirmed'");
    expect(source.match(/dq.latest_adjudication_id IS NULL OR dq.outcome IN \('duplicate_confirmed','insufficient_evidence'\)/g)).toHaveLength(3);
    expect(source).toContain("const identityNeedsReview = !identity");
  });

  test("confirmed duplicate holds both live-currency and TAHAWY Association balances from surplus", () => {
    const start = source.indexOf("const associationCount = BigInt");
    const end = source.indexOf("const commissionEventId", start);
    const settlement = source.slice(start, end);
    expect(settlement).toContain("identityNeedsReview ? 1 : 0");
    expect(settlement).toContain("'confirmed_unearned'");
    expect(settlement).toContain("budget-surplus-tahawy:\"+allocationId+\":association-no-eligible-merchants\",allocationId,identityNeedsReview ? 1 : 0");
    expect(settlement).not.toContain("'no_eligible_merchants'");
  });

  test("database independently blocks Association rewards and both Association surplus ledgers", () => {
    const migration = readFileSync(
      new URL("../migrations/0222_confirmed_duplicate_association_financial_hold.sql", import.meta.url),
      "utf8",
    );
    for (const table of [
      "association_pool_rewards",
      "association_reward_tahawy",
      "budget_surplus_entries",
      "budget_surplus_tahawy_entries",
    ]) {
      expect(migration).toContain("BEFORE INSERT ON " + table);
    }
    expect(migration.match(/dq.outcome IN \('duplicate_confirmed','insufficient_evidence'\)/g)).toHaveLength(4);
    expect(migration.match(/dq.latest_adjudication_id IS NULL/g)).toHaveLength(4);
    expect(migration).toContain("o.canonical_product_id IS NULL");
    expect(migration).toContain("ci.verification_status='verified'");
    expect(migration.match(/o.canonical_product_id IS NULL/g)).toHaveLength(4);
    expect(migration.match(/ci.verification_status='verified'/g)).toHaveLength(4);
  });

});
