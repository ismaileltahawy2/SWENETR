import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import {
  digestKey,
  passwordHash,
  incrementRateLimit,
} from "../src/lib/server/request-security.server";

let db: Database | undefined;

function rateLimitDatabase() {
  db = new Database(":memory:");
  db.exec(`
    CREATE TABLE rate_limits (
      rate_key TEXT PRIMARY KEY,
      attempt_count INTEGER NOT NULL,
      window_started_at TEXT NOT NULL
    )
  `);
  const sqlite = db;
  return {
    prepare(sql: string) {
      const statement = sqlite.query(sql);
      const runWithD1Result = (...values: unknown[]) => {
        const result = statement.run(...(values as never[]));
        return { success: true, meta: { changes: Number(result.changes) } };
      };
      return {
        run: runWithD1Result,
        bind: (...values: unknown[]) => ({
          run: () => runWithD1Result(...values),
          first: async <T>() => (statement.get(...(values as never[])) as T | undefined) ?? null,
        }),
      };
    },
  } as unknown as Parameters<typeof incrementRateLimit>[0];
}

afterEach(() => {
  db?.close();
  db = undefined;
});

test("rate limiter increments independently for each opaque key", async () => {
  const database = rateLimitDatabase();
  const firstKey = await digestKey("login-ip:203.0.113.10");
  const secondKey = await digestKey("login-account:203.0.113.10:user@example.test");

  expect(firstKey).not.toContain("203.0.113.10");
  expect(await incrementRateLimit(database, firstKey)).toBe(1);
  expect(await incrementRateLimit(database, firstKey)).toBe(2);
  expect(await incrementRateLimit(database, secondKey)).toBe(1);
  expect(await incrementRateLimit(database, firstKey)).toBe(3);
});

test("rate limiter resets an expired 15-minute window and removes stale counters", async () => {
  const database = rateLimitDatabase();
  const key = await digestKey("login-account:203.0.113.11:user@example.test");
  db!.query("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES (?,7,datetime('now','-16 minutes'))").run(key);
  db!.query("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES ('stale-key',99,datetime('now','-3 days'))").run();

  expect(await incrementRateLimit(database, key)).toBe(1);
  expect(db!.query("SELECT rate_key FROM rate_limits WHERE rate_key='stale-key'").get()).toBeNull();
});

test("password hashing is deterministic for a fixed salt and separates distinct salts", async () => {
  const saltA = btoa("0123456789abcdef");
  const saltB = btoa("fedcba9876543210");
  const first = await passwordHash("correct horse battery staple", saltA);

  expect(first).toBe(await passwordHash("correct horse battery staple", saltA));
  expect(first).not.toBe(await passwordHash("correct horse battery staple", saltB));
  expect(first).not.toBe(await passwordHash("different password", saltA));
});

test("request digest keys are stable and domain-separated", async () => {
  const input = "203.0.113.12";
  const registrationKey = await digestKey("register:" + input);
  const loginKey = await digestKey("login-ip:" + input);

  expect(registrationKey).toBe(await digestKey("register:" + input));
  expect(registrationKey).not.toBe(loginKey);
  expect(registrationKey).not.toContain(input);
});
