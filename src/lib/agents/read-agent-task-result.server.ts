/**
 * Server-only result read path. Result payloads are returned only to the
 * original mission requester or a server-authorized task-result reader.
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { MissionRequesterType } from "./validate-mission-plan";

export interface VerifiedTaskResultReader {
  readonly authenticated: true;
  readonly principalType: MissionRequesterType;
  readonly principalId: string;
  readonly tenantId: string;
  /** Stronger permission than reading mission progress; server-derived only. */
  readonly canReadTaskResults: boolean;
}

export type ReadAgentTaskResult =
  | { readonly status: "ok"; readonly taskId: string; readonly outputSchemaVersion: string; readonly result: unknown; readonly resultSha256: string; readonly createdAtEpochSeconds: number }
  | { readonly status: "not_found" | "not_authorized" | "integrity_error" | "invalid_request" | "conflict" };

interface TaskResultRow {
  readonly task_id: string;
  readonly tenant_id: string;
  readonly task_tenant_id: string;
  readonly requester_principal_type: string;
  readonly requester_principal_id: string;
  readonly output_schema_version: string;
  readonly result_json: string;
  readonly result_sha256: string;
  readonly created_at_epoch_seconds: number;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}

async function readAgentTaskResultInternal(
  db: D1Database,
  reader: VerifiedTaskResultReader,
  taskId: string,
): Promise<ReadAgentTaskResult> {
  if (!reader || reader.authenticated !== true ||
      !["agent","service","user","system"].includes(reader.principalType) ||
      typeof reader.principalId !== "string" || reader.principalId.trim() === "" ||
      typeof reader.tenantId !== "string" || reader.tenantId.trim() === "") {
    return { status: "not_authorized" };
  }
  if (typeof taskId !== "string" || taskId.trim() === "") return { status: "invalid_request" };
  const row = await db.prepare(
    `SELECT t.task_id,m.tenant_id,t.tenant_id AS task_tenant_id,m.requester_principal_type,m.requester_principal_id,
      r.output_schema_version,r.result_json,r.result_sha256,r.created_at_epoch_seconds
     FROM agent_task_results r
     JOIN agent_tasks t ON t.task_id=r.task_id
     JOIN agent_missions m ON m.mission_id=t.mission_id
     WHERE t.task_id=? AND m.tenant_id=? AND t.status='succeeded' LIMIT 1`,
  ).bind(taskId,reader.tenantId).first<TaskResultRow>();
  if (!row) return { status: "not_found" };
  if (row.task_tenant_id !== reader.tenantId || row.tenant_id !== reader.tenantId) {
    return { status: "conflict" };
  }
  if (reader.canReadTaskResults !== true &&
      (row.requester_principal_type !== reader.principalType ||
       row.requester_principal_id !== reader.principalId)) {
    return { status: "not_authorized" };
  }
  if (await sha256Hex(row.result_json) !== row.result_sha256) return { status: "integrity_error" };
  let result: unknown;
  try { result = JSON.parse(row.result_json); }
  catch { return { status: "integrity_error" }; }
  return {
    status: "ok", taskId: row.task_id, outputSchemaVersion: row.output_schema_version,
    result, resultSha256: row.result_sha256, createdAtEpochSeconds: row.created_at_epoch_seconds,
  };
}


/** Converts unexpected D1, cryptographic and decoding failures into a closed result. */
export async function readAgentTaskResult(
  db: D1Database,
  reader: VerifiedTaskResultReader,
  taskId: string,
): Promise<ReadAgentTaskResult> {
  try {
    return await readAgentTaskResultInternal(db, reader, taskId);
  } catch {
    return { status: "conflict" };
  }
}
