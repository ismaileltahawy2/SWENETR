import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { reconcilePendingAgentMissionAggregates } from "../src/lib/agents/reconcile-pending-agent-mission-aggregates.server";

function queueDatabase(options: { failAggregateRead?: boolean } = {}) {
  let pending = [{
    mission_id: "mission:test",
    tenant_id: "tenant:test",
  }];
  let attempts = 0;
  let deletes = 0;
  const db = {
    prepare(sql: string) {
      const statement = {
        bind() { return statement; },
        async all<T>() {
          return { success: true, results: pending as unknown as T[] };
        },
        async first<T>() {
          return { pending: pending.length } as T;
        },
        async run() {
          if (sql.startsWith("DELETE FROM agent_mission_aggregate_reconciliation_queue")) {
            deletes += 1;
            pending = [];
          } else if (sql.startsWith("UPDATE agent_mission_aggregate_reconciliation_queue")) {
            attempts += 1;
          }
          return { success: true, meta: { changes: 1 } };
        },
      };
      return statement;
    },
    async batch() {
      if (options.failAggregateRead) {
        return [
          { success: false, results: [] },
          { success: true, results: [] },
          { success: true, results: [] },
        ];
      }
      return [
        { success: true, results: [{ mission_id: "mission:test", status: "planning" }] },
        { success: true, results: [] },
        { success: true, results: [] },
      ];
    },
  } as unknown as D1Database;
  return {
    db,
    state: () => ({ pending: pending.length, attempts, deletes }),
  };
}

describe("durable mission aggregate reconciliation worker", () => {
  test("deletes a queue entry only after the aggregate is confirmed current", async () => {
    const fixture = queueDatabase();
    const result = await reconcilePendingAgentMissionAggregates(fixture.db,{maxItems:5});
    expect(result).toEqual({examined:1,reconciled:1,conflicts:0,pending:0});
    expect(fixture.state()).toEqual({pending:0,attempts:0,deletes:1});
  });

  test("retains and records a queue entry when aggregate reconciliation is unconfirmed", async () => {
    const fixture = queueDatabase({failAggregateRead:true});
    const result = await reconcilePendingAgentMissionAggregates(fixture.db,{maxItems:5});
    expect(result).toEqual({examined:1,reconciled:0,conflicts:1,pending:1});
    expect(fixture.state()).toEqual({pending:1,attempts:1,deletes:0});
  });

  test("enforces a bounded batch and optional tenant scope", async () => {
    const fixture = queueDatabase();
    await expect(reconcilePendingAgentMissionAggregates(fixture.db,{maxItems:26}))
      .rejects.toThrow("Invalid pending mission aggregate reconciliation input");
    await expect(reconcilePendingAgentMissionAggregates(fixture.db,{maxItems:5,tenantId:" "}))
      .rejects.toThrow("Invalid pending mission aggregate reconciliation input");
  });
});
