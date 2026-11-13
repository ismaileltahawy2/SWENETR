import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import type { D1Database } from "@cloudflare/workers-types";
import { consumeTaskBoundHumanApproval } from "../src/lib/ai/approval-consumption";

const input = {
  task: { taskId: "11111111-1111-4111-8111-111111111111" },
  approval: { approvalId: "approval-legacy-001" },
  actionDigest: `sha256:${"a".repeat(64)}`,
  now: "2026-11-13T10:05:00.000Z",
};

function createDatabase() {
  const sqlite = new Database(":memory:");
  sqlite.exec(readFileSync(
    new URL("../migrations/0185_ai_human_approval_one_time_consumption.sql", import.meta.url),
    "utf8",
  ));
  const adapter = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...next: unknown[]) { values = next; return this; },
        async run() {
          const result = sqlite.query(sql).run(...values as never[]);
          return { meta: { changes: result.changes } };
        },
      };
    },
  };
  return { sqlite, db: adapter as unknown as Pick<D1Database, "prepare"> };
}

describe("legacy AI approval consumption entry point", () => {
  test("rejects caller-supplied task and digest tuples without touching the ledger", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await expect(consumeTaskBoundHumanApproval(db, input)).resolves.toEqual({
        consumed: false,
        reason: "manifest_bound_path_required",
      });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_human_approval_consumptions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });
});
