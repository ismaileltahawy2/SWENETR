import { expect, test } from "bun:test";
import { prepareRegistrationReferral } from "../src/lib/commerce/registration-referral-command";

type CapturedStatement = { sql: string; values: unknown[] };
function fakeDatabase(referrerUserId: string | null) {
  const captured: CapturedStatement[] = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const statement = { sql, values };
          captured.push(statement);
          return {
            first: async <T,>() => (sql.startsWith("SELECT user_id") && referrerUserId
              ? { user_id: referrerUserId }
              : null) as T | null,
          };
        },
      };
    },
  };
  return { db, captured };
}

test("registration without a referral code prepares no referral writes", async () => {
  const { db, captured } = fakeDatabase(null);
  const result = await prepareRegistrationReferral(db as never, {
    userId: "new-user",
    sessionId: "new-session",
    referralCode: "  ",
  });

  expect(result).toEqual({ ok: true, statements: [] });
  expect(captured).toHaveLength(0);
});

test("registration rejects an unknown or inactive referral code before creating an edge", async () => {
  const { db, captured } = fakeDatabase(null);
  const result = await prepareRegistrationReferral(db as never, {
    userId: "new-user",
    sessionId: "new-session",
    referralCode: "BAD-CODE",
  });

  expect(result).toEqual({ ok: false });
  expect(captured).toHaveLength(1);
  expect(captured[0]?.sql).toContain("status='active'");
  expect(captured[0]?.values).toEqual(["BAD-CODE"]);
});

test("registration prepares verified ancestry and an atomic missing-edge rollback guard", async () => {
  const { db, captured } = fakeDatabase("referrer-user");
  const result = await prepareRegistrationReferral(db as never, {
    userId: "new-user",
    sessionId: "new-session",
    referralCode: "VALID-CODE",
  });

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.statements).toHaveLength(2);
  expect(captured).toHaveLength(3);
  expect(captured[0]?.sql).toContain("SELECT user_id FROM user_referral_codes");
  expect(captured[1]?.sql).toContain("'verified'");
  expect(captured[1]?.sql).toContain("'registration_code'");
  expect(captured[1]?.values.slice(1)).toEqual([
    "new-user",
    "new-session",
    "new-user",
    "referrer-user",
    "VALID-CODE",
    "new-user",
  ]);
  expect(captured[2]?.sql).toContain("registration_edge_guard");
  expect(captured[2]?.sql).toContain("WHERE NOT EXISTS");
  expect(captured[2]?.values[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  expect(captured[2]?.values).toHaveLength(3);
  expect(captured[2]?.values.slice(1)).toEqual(["new-user", "new-user"]);
});

test("registration self-referral prepares a batch guard that prevents account creation", async () => {
  const { db, captured } = fakeDatabase("new-user");
  const result = await prepareRegistrationReferral(db as never, {
    userId: "new-user",
    sessionId: "new-session",
    referralCode: "OWN-CODE",
  });

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.statements).toHaveLength(2);
  expect(captured[1]?.sql).toContain("user_referral_codes.user_id<>?");
  expect(captured[1]?.values.at(-1)).toBe("new-user");
  expect(captured[2]?.sql).toContain("WHERE NOT EXISTS");
  expect(captured[2]?.sql).toContain("registration_edge_guard");
  expect(captured[2]?.values[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  expect(captured[2]?.values).toHaveLength(3);
  expect(captured[2]?.values.slice(1)).toEqual(["new-user", "new-user"]);
});
