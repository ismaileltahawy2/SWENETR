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
});
