import { expect, test } from "bun:test";
import { incrementRateLimit } from "../src/lib/server/request-security.server";

type RateLimitState = {
  cleanup: { success: boolean };
  increment: { success: boolean; meta?: { changes?: number } };
  row: { attempt_count: number } | null;
};

function mockDatabase(state: RateLimitState) {
  return {
    prepare(sql: string) {
      if (sql.startsWith("DELETE FROM rate_limits")) {
        return { run: async () => state.cleanup };
      }
      if (sql.startsWith("INSERT INTO rate_limits")) {
        return { bind: () => ({ run: async () => state.increment }) };
      }
      if (sql.startsWith("SELECT attempt_count FROM rate_limits")) {
        return { bind: () => ({ first: async () => state.row }) };
      }
      throw new Error("Unexpected SQL in rate-limit test: " + sql);
    },
  } as never;
}

function confirmedState(): RateLimitState {
  return {
    cleanup: { success: true },
    increment: { success: true, meta: { changes: 1 } },
    row: { attempt_count: 7 },
  };
}

test("rate limiter returns the persisted count after confirmed writes", async () => {
  expect(await incrementRateLimit(mockDatabase(confirmedState()), "rate-key")).toBe(7);
});

test("rate limiter fails closed when cleanup or increment is not confirmed", async () => {
  const cleanupFailure = confirmedState();
  cleanupFailure.cleanup = { success: false };
  await expect(incrementRateLimit(mockDatabase(cleanupFailure), "rate-key")).rejects.toThrow("rate-limit cleanup was not confirmed");

  const writeFailure = confirmedState();
  writeFailure.increment = { success: false, meta: { changes: 1 } };
  await expect(incrementRateLimit(mockDatabase(writeFailure), "rate-key")).rejects.toThrow("rate-limit increment was not confirmed");

  const noChange = confirmedState();
  noChange.increment.meta = { changes: 0 };
  await expect(incrementRateLimit(mockDatabase(noChange), "rate-key")).rejects.toThrow("rate-limit increment was not confirmed");
});

test("rate limiter never substitutes a default count for a missing or invalid row", async () => {
  const missing = confirmedState();
  missing.row = null;
  await expect(incrementRateLimit(mockDatabase(missing), "rate-key")).rejects.toThrow("persisted rate-limit counter could not be confirmed");

  for (const attempt_count of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    const invalid = confirmedState();
    invalid.row = { attempt_count };
    await expect(incrementRateLimit(mockDatabase(invalid), "rate-key")).rejects.toThrow("persisted rate-limit counter could not be confirmed");
  }
});
