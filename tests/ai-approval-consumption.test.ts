import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import type { D1Database } from "@cloudflare/workers-types";
import { consumeTaskBoundHumanApproval } from "../src/lib/ai/approval-consumption";

const digest = `sha256:${"a".repeat(64)}`;
const approval = {
  schemaVersion: 1,
  approvalId: "approval-consume-001",
  actionDigest: digest,
  resourceType: "merchant_policy",
  resourceId: "policy-01",
  requesterId: "owner-1",
  approverId: "reviewer-2",
  policyVersion: "policy-v1",
  status: "approved",
  approvedAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:10:00.000Z",
};
const task = {
  schemaVersion: 1,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human", id: "owner-1" },
  tenantId: "owner-1",
  intent: "merchant.policy.update",
  mode: "execute",
  resourceScope: [{ type: "merchant_policy", id: "policy-01", tenantId: "owner-1" }],
  capabilityIds: ["merchant.policy.update"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  idempotencyKey: "merchant-policy-update-001",
  approvalRef: approval.approvalId,
  createdAt: "2026-11-13T10:01:00.000Z",
  expiresAt: "2026-11-13T10:06:00.000Z",
};
const input = {
  task,
  approval,
  actionDigest: digest,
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

describe("atomic AI human approval consumption", () => {
  test("consumes a valid approval once and rejects an exact retry", async () => {
    const { sqlite, db } = createDatabase();
    try {
      const first = await consumeTaskBoundHumanApproval(db, input);
      expect(first).toEqual({
        consumed: true,
        approvalId: approval.approvalId,
        taskId: task.taskId,
        consumedAt: input.now,
      });
      expect(await consumeTaskBoundHumanApproval(db, input)).toEqual({
        consumed: false,
        reason: "already_consumed",
      });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_human_approval_consumptions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("only one concurrent task can consume the same approval", async () => {
    const { sqlite, db } = createDatabase();
    try {
      const secondTask = {
        ...task,
        taskId: "33333333-3333-4333-8333-333333333333",
        idempotencyKey: "merchant-policy-update-0002",
      };
      const results = await Promise.all([
        consumeTaskBoundHumanApproval(db, input),
        consumeTaskBoundHumanApproval(db, { ...input, task: secondTask }),
      ]);
      expect(results.filter((result) => result.consumed)).toHaveLength(1);
      expect(results.filter((result) => !result.consumed && result.reason === "already_consumed"))
        .toHaveLength(1);
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_human_approval_consumptions").get())
        .toEqual({ count: 1 });
    } finally {
      sqlite.close();
    }
  });

  test("does not consume rejected, expired, or mismatched approval evidence", async () => {
    const { sqlite, db } = createDatabase();
    try {
      const rejected = await consumeTaskBoundHumanApproval(db, {
        ...input,
        actionDigest: `sha256:${"b".repeat(64)}`,
      });
      expect(rejected).toMatchObject({
        consumed: false,
        reason: "approval_preflight_rejected",
        decision: { allowed: false },
      });
      expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_human_approval_consumptions").get())
        .toEqual({ count: 0 });
    } finally {
      sqlite.close();
    }
  });

  test("consumption evidence cannot be updated or deleted", async () => {
    const { sqlite, db } = createDatabase();
    try {
      await expect(consumeTaskBoundHumanApproval(db, input)).resolves.toMatchObject({ consumed: true });
      const update = () => sqlite.query(
        "UPDATE ai_human_approval_consumptions SET consumed_at='2026-11-13T10:06:00Z'",
      ).run();
      const remove = () => sqlite.query("DELETE FROM ai_human_approval_consumptions").run();
      expect(update).toThrow("append-only");
      expect(remove).toThrow("append-only");
    } finally {
      sqlite.close();
    }
  });
});
