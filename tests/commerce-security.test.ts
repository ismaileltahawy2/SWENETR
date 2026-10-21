import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
const wranglerConfig = JSON.parse(
  readFileSync(new URL("../wrangler.cloudflare.jsonc", import.meta.url), "utf8"),
) as {
  name?: string;
  d1_databases?: Array<{
    binding?: string;
    database_name?: string;
    database_id?: string;
    migrations_dir?: string;
  }>;
};

test("order transitions are enforced by the server and event writes are conditional", () => {
  expect(api).toContain('const expectedStatus = data.status === "accepted" ? "pending" : "accepted"');
  expect(api).toContain("AND status=?");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("status IN ('pending','accepted')");
  expect(api).toContain("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled')");
});

test("login and registration use bounded attempt windows", () => {
  expect(api).toContain("datetime('now','-15 minutes')");
  expect(api).toContain("incrementRateLimit(db, rateKey) > 10");
  expect(api).toContain("incrementRateLimit(db, ipKey) > 5");
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
});

test("Cloudflare adapter remains bound to the isolated staging database", () => {
  expect(wranglerConfig.name).toBe("swenetr-isolated-test");
  expect(wranglerConfig.d1_databases).toHaveLength(1);
  expect(wranglerConfig.d1_databases?.[0]).toEqual({
    binding: "DB",
    database_name: "swenetr-staging",
    database_id: "e36cab97-5646-488c-b4a5-c20f3296b20e",
    migrations_dir: "migrations",
  });
});
