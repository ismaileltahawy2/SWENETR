import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");

test("order transitions are enforced by the server and event writes are conditional", () => {
  expect(api).toContain('const expectedStatus = data.status === "accepted" ? "pending" : "accepted"');
  expect(api).toContain("AND status=?");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("status IN ('pending','accepted')");
  expect(api).toContain("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled')");
});

test("login and registration use bounded attempt windows", () => {
  expect(api).toContain("datetime('now','-15 minutes')");
  expect(api).toContain("ipAttempts > 30 || accountAttempts > 10");
  expect(api).toContain('digestKey("login-ip:" + ip)');
  expect(api).toContain('digestKey("login-account:" + ip + ":" + data.email.toLowerCase())');
  expect(api).toContain("incrementRateLimit(db, ipKey) > 5");
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
});

test("successful login clears only the account-specific limiter", () => {
  const start = api.indexOf("export const loginAccount");
  const end = api.indexOf("export const logoutAccount", start + 1);
  const login = api.slice(start, end);
  expect(login).toContain('DELETE FROM rate_limits WHERE rate_key=?').toBeTruthy();
  expect(login).toContain('.bind(accountRateKey)');
  expect(login).not.toContain('.bind(ipRateKey)');
});
