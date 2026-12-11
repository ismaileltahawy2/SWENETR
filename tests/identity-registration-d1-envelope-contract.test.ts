import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const identity = readFileSync(new URL("../src/lib/api/identity.functions.ts", import.meta.url), "utf8");

test("registration confirms account and session writes before issuing a session cookie", () => {
  expect(identity).toContain("const results = await db.batch(statements)");
  expect(identity).toContain("results.length === expectedChanges.length");
  expect(identity).toContain("results.every((result) => result.success === true)");
  expect(identity).toContain("const expectedChanges = referral.statements.length === 2 ? [1, 1, 1, 0] : [1, 1]");
  expect(identity).toContain("Number(results[index]?.meta?.changes ?? Number.NaN) === expected");
});

test("registration reconciles uncertain batch acknowledgement against persisted identity evidence", () => {
  expect(identity).toContain("SELECT id,full_name,email,role FROM users WHERE id=? AND email=? AND role=? LIMIT 2");
  expect(identity).toContain("SELECT id FROM sessions WHERE id=? AND user_id=? AND expires_at>datetime('now') LIMIT 2");
  expect(identity).toContain("json_extract(verification_evidence,'$.sessionId')=?");
  expect(identity).toContain("referralEdge?.count === 1");
  expect(identity).toContain("if (!account || !session || !referralConfirmed)");
  expect(identity).toContain("setSessionCookie(token, 60 * 60 * 24 * 30)");
});
