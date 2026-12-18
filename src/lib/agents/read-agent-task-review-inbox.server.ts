/**
 * Read-only inbox for quarantined tasks requiring a human review decision.
 *
 * Results are scoped by the authenticated reviewer's exact, currently active
 * tenant/capability/resource/operation/policy grant. No task input, result,
 * effect payload, lease token or credential material is returned.
 */
import type { D1Database } from "@cloudflare/workers-types";

export interface AgentTaskReviewInboxReviewer {
  readonly authenticated: true;
  readonly userId: string;
}

export interface AgentTaskReviewInboxItem {
  readonly task_id: string;
  readonly mission_id: string;
  readonly task_key: string;
  readonly agent_key: string;
  readonly agent_name: string;
  readonly capability_key: string;
  readonly resource_type: string;
  readonly resource_id: string;
  readonly operation: string;
  readonly policy_version: string;
  readonly created_at_epoch_seconds: number;
  readonly updated_at_epoch_seconds: number;
  readonly age_seconds: number;
}

export type AgentTaskReviewInboxResult =
  | { readonly status: "available"; readonly items: readonly AgentTaskReviewInboxItem[] }
  | { readonly status: "not_authorized" | "invalid_request" | "conflict" };

async function readAgentTaskReviewInboxInternal(
  db: D1Database,
  reviewer: AgentTaskReviewInboxReviewer,
  options: { readonly limit?: number; readonly nowEpochSeconds?: number } = {},
): Promise<AgentTaskReviewInboxResult> {
  if (!reviewer || reviewer.authenticated !== true ||
      typeof reviewer.userId !== "string" || reviewer.userId.trim() === "") {
    return { status: "not_authorized" };
  }
  const limit = options.limit ?? 50;
  const now = options.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 ||
      !Number.isInteger(now) || now < 0) {
    return { status: "invalid_request" };
  }

  const result = await db.prepare(
    `SELECT t.task_id,t.mission_id,t.task_key,a.agent_key,a.display_name AS agent_name,
       c.capability_key,t.resource_type,t.resource_id,t.operation,t.policy_version,
       t.created_at_epoch_seconds,t.updated_at_epoch_seconds
     FROM agent_tasks t
     JOIN agent_missions m ON m.mission_id=t.mission_id
     JOIN agent_registry a ON a.agent_id=t.assigned_agent_id
     JOIN agent_capability_definitions c ON c.capability_id=t.required_capability_id
     WHERE t.status='needs_human_review'
       AND t.tenant_id=m.tenant_id
       AND c.status='active' AND c.approval_class='human'
       AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=?)
       AND NOT EXISTS (
         SELECT 1 FROM agent_task_leases l
         WHERE l.task_id=t.task_id AND l.released_at_epoch_seconds IS NULL
       )
       AND EXISTS (
         SELECT 1 FROM agent_reviewer_grants g
         WHERE g.reviewer_user_id=?
           AND g.tenant_id=m.tenant_id
           AND g.capability_id=t.required_capability_id
           AND g.resource_type=t.resource_type
           AND g.resource_id=t.resource_id
           AND g.operation=t.operation
           AND g.policy_version=t.policy_version
           AND g.status='active'
           AND g.not_before_epoch_seconds<=?
           AND g.expires_at_epoch_seconds>?
       )
     ORDER BY t.updated_at_epoch_seconds ASC,t.task_id ASC
     LIMIT ?`,
  ).bind(reviewer.userId, reviewer.userId, now, now, limit).all<Omit<AgentTaskReviewInboxItem, "age_seconds">>();

  if (result.success !== true || !Array.isArray(result.results)) {
    throw new Error("Agent task review inbox read was not confirmed by D1.");
  }

  return {
    status: "available",
    items: result.results.map((item) => ({
      ...item,
      age_seconds: Math.max(0, now - item.updated_at_epoch_seconds),
    })),
  };
}


/** Converts unexpected D1 and persisted-row processing failures into a closed result. */
export async function readAgentTaskReviewInbox(
  db: D1Database,
  reviewer: AgentTaskReviewInboxReviewer,
  options: { readonly limit?: number; readonly nowEpochSeconds?: number } = {},
): Promise<AgentTaskReviewInboxResult> {
  try {
    return await readAgentTaskReviewInboxInternal(db, reviewer, options);
  } catch {
    return { status: "conflict" };
  }
}
