import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { listOwnedAiTaskStateEvents } from "../src/lib/ai/task-state-event-queries";

const taskId = "11111111-1111-4111-8111-111111111111";

function setup() {
  const sqlite = new Database(":memory:");
  sqlite.exec(readFileSync("migrations/0186_ai_task_state_ledger.sql", "utf8"));
  sqlite.prepare(`INSERT INTO ai_task_runs
    (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,
     approval_ref,envelope_json,state,version,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,'policy_checked',1,?,?)`).run(
      taskId, "tenant-1", "human", "user-1", "read", null, null, "{}",
      "2026-11-14T07:00:00.000Z", "2026-11-14T07:01:00.000Z",
    );
  sqlite.prepare(`INSERT INTO ai_task_state_events
    (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(
      "event-0", taskId, 0, null, "queued", "human", "user-1",
      "task_created", "2026-11-14T07:00:00.000Z",
    );
  sqlite.prepare(`INSERT INTO ai_task_state_events
    (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(
      "event-1", taskId, 1, "queued", "policy_checked", "system", "internal-agent-id",
      "task_policy_authorized", "2026-11-14T07:01:00.000Z",
    );
  return sqlite;
}

describe("owner-scoped AI task state event query", () => {
  test("returns ordered transition summaries without internal actor identifiers", async () => {
    const sqlite = setup();
    try {
      const events = await listOwnedAiTaskStateEvents(sqlite as never, {
        taskId, tenantId: "tenant-1", principalId: "user-1",
      });
      expect(events).toEqual([
        {
          version: 0, fromState: null, toState: "queued", actorKind: "human",
          reasonCode: "task_created", occurredAt: "2026-11-14T07:00:00.000Z",
        },
        {
          version: 1, fromState: "queued", toState: "policy_checked", actorKind: "system",
          reasonCode: "task_policy_authorized", occurredAt: "2026-11-14T07:01:00.000Z",
        },
      ]);
      expect(JSON.stringify(events)).not.toContain("internal-agent-id");
    } finally {
      sqlite.close();
    }
  });

  test("does not reveal events across tenant or principal boundaries", async () => {
    const sqlite = setup();
    try {
      expect(await listOwnedAiTaskStateEvents(sqlite as never, {
        taskId, tenantId: "other-tenant", principalId: "user-1",
      })).toEqual([]);
      expect(await listOwnedAiTaskStateEvents(sqlite as never, {
        taskId, tenantId: "tenant-1", principalId: "other-user",
      })).toEqual([]);
    } finally {
      sqlite.close();
    }
  });

  test("rejects accessor-backed identity without invoking getters", async () => {
    const sqlite = setup();
    try {
      let getterCalls = 0;
      const hostile = Object.defineProperty({
        taskId, tenantId: "tenant-1", principalId: "user-1",
      }, "principalId", {
        enumerable: true,
        get() { getterCalls += 1; return "user-1"; },
      });
      expect(await listOwnedAiTaskStateEvents(sqlite as never, hostile as never)).toEqual([]);
      expect(getterCalls).toBe(0);
    } finally {
      sqlite.close();
    }
  });

  test("rejects blank identity values without querying", async () => {
    const sqlite = setup();
    try {
      expect(await listOwnedAiTaskStateEvents(sqlite as never, {
        taskId: " ", tenantId: "tenant-1", principalId: "user-1",
      })).toEqual([]);
    } finally {
      sqlite.close();
    }
  });
  test("returns the newest 50 events in chronological order", async () => {
    const descendingRows = Array.from({ length: 50 }, (_, index) => {
      const version = 59 - index;
      return {
        version,
        from_state: version === 0 ? null : "dispatched",
        to_state: version === 59 ? "succeeded" : "dispatched",
        actor_kind: "system",
        reason_code: "transition",
        occurred_at: `2026-11-14T07:${String(version).padStart(2, "0")}:00.000Z`,
      };
    });
    let sql = "";
    const db = {
      prepare(statement: string) {
        sql = statement;
        return {
          bind() {
            return {
              all: async () => ({ results: descendingRows }),
            };
          },
        };
      },
    };
    const events = await listOwnedAiTaskStateEvents(db as never, {
      taskId, tenantId: "tenant-1", principalId: "user-1",
    });
    expect(sql).toContain("ORDER BY e.version DESC LIMIT 50");
    expect(events).toHaveLength(50);
    expect(events[0]?.version).toBe(10);
    expect(events[49]?.version).toBe(59);
  });

});
