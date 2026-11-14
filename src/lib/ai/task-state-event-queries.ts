import type { D1Database } from "@cloudflare/workers-types";

type Database = Pick<D1Database, "prepare">;

export type AiTaskStateEventSummary = {
  version: number;
  fromState: string | null;
  toState: string;
  actorKind: string;
  reasonCode: string;
  occurredAt: string;
};

/**
 * Reads a bounded, non-sensitive transition history only when the task belongs
 * to the supplied human principal and tenant. Actor identifiers are deliberately
 * excluded; the append-only ledger remains the source of audit truth.
 */
export async function listOwnedAiTaskStateEvents(
  db: Database,
  input: { taskId: string; tenantId: string; principalId: string },
): Promise<AiTaskStateEventSummary[]> {
  if (!input.taskId.trim() || !input.tenantId.trim() || !input.principalId.trim()
    || input.taskId.length > 128 || input.tenantId.length > 128
    || input.principalId.length > 128) {
    return [];
  }

  const rows = await db.prepare(
    `SELECT e.version,e.from_state,e.to_state,e.actor_kind,e.reason_code,e.occurred_at
     FROM ai_task_state_events e
     JOIN ai_task_runs r ON r.task_id=e.task_id
     WHERE e.task_id=? AND r.tenant_id=?
       AND r.principal_kind='human' AND r.principal_id=?
     ORDER BY e.version ASC LIMIT 50`,
  ).bind(input.taskId, input.tenantId, input.principalId).all<{
    version: number; from_state: string | null; to_state: string;
    actor_kind: string; reason_code: string; occurred_at: string;
  }>();

  return (rows.results ?? []).map((row) => ({
    version: row.version,
    fromState: row.from_state,
    toState: row.to_state,
    actorKind: row.actor_kind,
    reasonCode: row.reason_code,
    occurredAt: row.occurred_at,
  }));
}
