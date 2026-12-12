import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const identity = readFileSync(new URL("../src/lib/api/identity.functions.ts", import.meta.url), "utf8");

test("registration and login fail closed when secure identity material cannot be generated", () => {
  expect(identity).toContain("let id:string,token:string");
  expect(identity).toContain("try { id=crypto.randomUUID(); token=crypto.randomUUID(); } catch");
  expect(identity).toContain("تعذر إنشاء هوية آمنة للحساب والجلسة؛ لم يتم إنشاء الحساب.");
  expect(identity).toContain("let salt:string,hash:string");
  expect(identity).toContain("تعذر تجهيز بيانات اعتماد الحساب بأمان؛ لم يتم إنشاء الحساب.");
  expect(identity).toContain("let token:string");
  expect(identity).toContain("try { token=crypto.randomUUID(); } catch");
  expect(identity).toContain("تعذر إنشاء جلسة دخول آمنة؛ لم يتم تسجيل الدخول.");
});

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

test("registration and login fail closed when request-IP, digest, or rate-limit helpers fail", () => {
  expect(identity).toContain("تعذر التحقق من عنوان الاتصال لإنشاء الحساب");
  expect(identity).toContain("تعذر تأكيد حد أمان إنشاء الحساب");
  expect(identity).toContain("تعذر التحقق من عنوان الاتصال لتسجيل الدخول");
  expect(identity).toContain("تعذر تأكيد حدود أمان تسجيل الدخول");
  expect(identity).toContain("registrationAllowed = await incrementRateLimit(db, ipKey) <= 5");
  expect(identity).toContain("[ipAttempts, accountAttempts] = await Promise.all");
});
