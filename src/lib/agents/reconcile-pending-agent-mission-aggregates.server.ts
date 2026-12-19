/**
 * Bounded worker for durable mission aggregate reconciliation requests.
 *
 * Queue entries are written in the same D1 batch as aggregate-affecting task transitions.
 * A request is removed only after the mission aggregate is confirmed updated
 * or already current. Failures remain durable and accrue a bounded audit count.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { syncAgentMissionAggregate } from "./sync-agent-mission-aggregate.server";

export interface ReconcilePendingMissionAggregatesInput {
  readonly maxItems: number;
  readonly tenantId?: string;
}

export interface ReconcilePendingMissionAggregatesSummary {
  readonly examined: number;
  readonly reconciled: number;
  readonly conflicts: number;
  readonly pending: number;
}

interface PendingAggregateRow {
  readonly mission_id: string;
  readonly tenant_id: string;
  readonly request_revision: number;
}

export async function reconcilePendingAgentMissionAggregates(
  db: D1Database,
  input: ReconcilePendingMissionAggregatesInput,
): Promise<ReconcilePendingMissionAggregatesSummary> {
  if (!input || !Number.isSafeInteger(input.maxItems) ||
      input.maxItems < 1 || input.maxItems > 25 ||
      (input.tenantId !== undefined &&
        (typeof input.tenantId !== "string" || input.tenantId.trim() === ""))) {
    throw new TypeError("Invalid pending mission aggregate reconciliation input");
  }

  const summary = { examined: 0, reconciled: 0, conflicts: 0, pending: 0 };
  const rowsResult = await db.prepare(
    `SELECT mission_id,tenant_id,request_revision
     FROM agent_mission_aggregate_reconciliation_queue
     WHERE (? IS NULL OR tenant_id=?)
     ORDER BY COALESCE(last_attempt_at_epoch_seconds,requested_at_epoch_seconds),requested_at_epoch_seconds,mission_id
     LIMIT ?`,
  ).bind(input.tenantId ?? null,input.tenantId ?? null,input.maxItems)
    .all<PendingAggregateRow>();
  if (rowsResult.success !== true || !Array.isArray(rowsResult.results)) {
    throw new Error("Pending mission aggregate queue selection was not confirmed by D1");
  }

  for (const row of rowsResult.results) {
    summary.examined += 1;
    let outcome: "reconciled" | "conflict" = "conflict";
    try {
      const result = await syncAgentMissionAggregate(db,row.tenant_id,row.mission_id);
      if (result.status === "updated" || result.status === "unchanged") {
        const deleted = await db.prepare(
          `DELETE FROM agent_mission_aggregate_reconciliation_queue
           WHERE mission_id=? AND tenant_id=? AND request_revision=?`,
        ).bind(row.mission_id,row.tenant_id,row.request_revision).run();
        if (deleted.success === true && (deleted.meta?.changes ?? 0) === 1) {
          outcome = "reconciled";
        } else if (deleted.success === true && (deleted.meta?.changes ?? 0) === 0) {
          const newerRequest = await db.prepare(
            `SELECT request_revision FROM agent_mission_aggregate_reconciliation_queue
             WHERE mission_id=? AND tenant_id=? LIMIT 1`,
          ).bind(row.mission_id,row.tenant_id).first<{request_revision:number}>();
          if (!newerRequest) outcome = "reconciled";
        }
      }
    } catch {
      outcome = "conflict";
    }

    if (outcome === "reconciled") {
      summary.reconciled += 1;
      continue;
    }

    summary.conflicts += 1;
    try {
      await db.prepare(
        `UPDATE agent_mission_aggregate_reconciliation_queue
         SET attempts=MIN(attempts+1,2147483647),last_attempt_at_epoch_seconds=?,
             last_error_code='aggregate_reconciliation_unconfirmed'
         WHERE mission_id=? AND tenant_id=? AND request_revision=?`,
      ).bind(Math.floor(Date.now()/1000),row.mission_id,row.tenant_id,row.request_revision).run();
    } catch {
      // Keep the original queue row; failure to record an attempt cannot erase it.
    }
  }

  const pendingResult = await db.prepare(
    `SELECT COUNT(*) AS pending
     FROM agent_mission_aggregate_reconciliation_queue
     WHERE (? IS NULL OR tenant_id=?)`,
  ).bind(input.tenantId ?? null,input.tenantId ?? null)
    .first<{pending:number}>();
  if (!pendingResult || !Number.isSafeInteger(pendingResult.pending) || pendingResult.pending < 0) {
    throw new Error("Pending mission aggregate queue count was not confirmed by D1");
  }
  summary.pending = pendingResult.pending;
  return summary;
}
