/**
 * Server-only mission draft persistence.
 *
 * The caller must pass a requester principal derived from trusted server
 * authentication middleware. This service validates agent/capability registry
 * compatibility and stores only mission/task intent plus dependency edges.
 * It does not issue grants, authorize execution, dispatch workers or run tools.
 */
import type { D1Database } from "@cloudflare/workers-types";
import {
  canonicalMissionJson,
  validateMissionPlan,
  type MissionPlanProposal,
  type MissionRequesterType,
} from "./validate-mission-plan";

export interface VerifiedMissionRequester {
  readonly authenticated: true;
  readonly principalType: MissionRequesterType;
  readonly principalId: string;
  readonly tenantId: string;
}

export interface MissionSchemaRegistry {
  readonly validateInput: (schemaVersion: string, value: unknown) => boolean;
  readonly isOutputSchemaRegistered: (schemaVersion: string) => boolean;
}

export interface CreateAgentMissionInput {
  readonly missionId: string;
  readonly idempotencyKey: string;
  readonly proposal: MissionPlanProposal;
}

export type CreateAgentMissionResult =
  | { readonly status: "created" | "already_exists"; readonly missionId: string; readonly taskIds: Readonly<Record<string,string>>; readonly planSha256: string }
  | { readonly status: "conflict" | "not_authorized" | "invalid_plan" | "schema_rejected" | "invalid_request" };

interface AgentCapabilityContractRow {
  readonly lifecycle_state: string;
  readonly input_schema_version: string;
  readonly output_schema_version: string;
  readonly risk_ceiling: number;
  readonly capability_status: string;
  readonly resource_type: string;
  readonly operation: string;
  readonly policy_version: string;
  readonly risk_tier: number;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

const validIdentifier = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9:._/-]{0,127}$/.test(value);

function mapPersistedTaskIds(
  rows: readonly { task_key: string; task_id: string }[],
  expectedTaskKeys: readonly string[],
): Record<string,string> | null {
  if (rows.length !== expectedTaskKeys.length) return null;
  const expected = new Set(expectedTaskKeys);
  const seen = new Set<string>();
  const taskIds: Record<string,string> = {};
  for (const row of rows) {
    if (!row || typeof row.task_key !== "string" || !expected.has(row.task_key) ||
        seen.has(row.task_key) || typeof row.task_id !== "string" || row.task_id.trim() === "") {
      return null;
    }
    seen.add(row.task_key);
    taskIds[row.task_key] = row.task_id;
  }
  return seen.size === expected.size ? taskIds : null;
}

export async function createAgentMissionDraft(
  db: D1Database,
  requester: VerifiedMissionRequester,
  input: CreateAgentMissionInput,
  schemas: MissionSchemaRegistry,
): Promise<CreateAgentMissionResult> {
  if (!requester || requester.authenticated !== true ||
      !["agent","service","user","system"].includes(requester.principalType) ||
      !validIdentifier(requester.principalId) || !validIdentifier(requester.tenantId)) {
    return { status: "not_authorized" };
  }
  if (!input || !validIdentifier(input.missionId) ||
      typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length < 8 ||
      input.idempotencyKey.length > 200 || !input.proposal ||
      !schemas || typeof schemas.validateInput !== "function" ||
      typeof schemas.isOutputSchemaRegistered !== "function") {
    return { status: "invalid_request" };
  }

  const proposal: MissionPlanProposal = {
    ...input.proposal,
    tenantId: requester.tenantId,
    requesterPrincipalType: requester.principalType,
    requesterPrincipalId: requester.principalId,
  };
  const validation = validateMissionPlan(proposal);
  if (!validation.ok) return { status: "invalid_plan" };
  const missionInputJson = canonicalMissionJson(proposal.input);
  if (missionInputJson === null) return { status: "invalid_plan" };

  let missionInputValid: boolean;
  try { missionInputValid = schemas.validateInput(proposal.inputSchemaVersion, proposal.input) === true; }
  catch { return { status: "schema_rejected" }; }
  if (!missionInputValid) return { status: "schema_rejected" };

  for (const task of proposal.tasks) {
    let taskInputValid: boolean;
    let outputSchemaValid: boolean;
    try {
      taskInputValid = schemas.validateInput(task.inputSchemaVersion, task.input) === true;
      outputSchemaValid = schemas.isOutputSchemaRegistered(task.outputSchemaVersion) === true;
    } catch {
      return { status: "schema_rejected" };
    }
    if (!taskInputValid || !outputSchemaValid) return { status: "schema_rejected" };
  }

  const missionInputSha256 = await sha256Hex(missionInputJson);
  const planSha256 = await sha256Hex(validation.value.canonicalPlanJson);
  const existing = await db.prepare(
    "SELECT mission_id,tenant_id,requester_principal_type,requester_principal_id,input_sha256,plan_sha256 FROM agent_missions WHERE idempotency_key=? LIMIT 1",
  ).bind(input.idempotencyKey).first<{
    mission_id: string; tenant_id: string; requester_principal_type: string;
    requester_principal_id: string; input_sha256: string; plan_sha256: string;
  }>();
  if (existing) {
    if (existing.mission_id !== input.missionId || existing.tenant_id !== requester.tenantId ||
        existing.requester_principal_type !== requester.principalType ||
        existing.requester_principal_id !== requester.principalId ||
        existing.input_sha256 !== missionInputSha256 || existing.plan_sha256 !== planSha256) {
      return { status: "conflict" };
    }
    const rows = await db.prepare("SELECT task_key,task_id FROM agent_tasks WHERE mission_id=? ORDER BY task_key")
      .bind(existing.mission_id).all<{task_key:string;task_id:string}>();
    if (rows.success !== true || !Array.isArray(rows.results)) return { status: "conflict" };
    const taskIds = mapPersistedTaskIds(rows.results, proposal.tasks.map(task => task.taskKey));
    if (!taskIds) return { status: "conflict" };
    return { status: "already_exists", missionId: existing.mission_id, taskIds, planSha256 };
  }

  const contracts = await Promise.all(proposal.tasks.map(task =>
    db.prepare(
      `SELECT a.lifecycle_state,a.input_schema_version,a.output_schema_version,a.risk_ceiling,
        c.status AS capability_status,c.resource_type,c.operation,c.policy_version,c.risk_tier
       FROM agent_registry a JOIN agent_capability_definitions c ON c.capability_id=?
       WHERE a.agent_id=? LIMIT 1`,
    ).bind(task.requiredCapabilityId,task.assignedAgentId).first<AgentCapabilityContractRow>(),
  ));
  for (let index=0; index<proposal.tasks.length; index+=1) {
    const task = proposal.tasks[index];
    const contract = contracts[index];
    if (!contract || contract.lifecycle_state !== "active" ||
        contract.capability_status !== "active" ||
        contract.resource_type !== task.resourceType ||
        contract.operation !== task.operation ||
        contract.policy_version !== task.policyVersion ||
        contract.input_schema_version !== task.inputSchemaVersion ||
        contract.output_schema_version !== task.outputSchemaVersion ||
        contract.risk_ceiling < contract.risk_tier) {
      return { status: "not_authorized" };
    }
  }

  const now = Math.floor(Date.now()/1000);
  const taskIds: Record<string,string> = {};
  for (const task of proposal.tasks) taskIds[task.taskKey] = crypto.randomUUID();
  const statements = [
    db.prepare(
      `INSERT INTO agent_missions
       (mission_id,mission_type,tenant_id,requester_principal_type,requester_principal_id,
        input_schema_version,input_json,input_sha256,plan_version,plan_json,plan_sha256,
        policy_version,status,deadline_epoch_seconds,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds)
       VALUES (?,?,?,?,?,?,?,?,?, ?,?,?,'queued',?,?,?,?)`,
    ).bind(input.missionId,proposal.missionType,requester.tenantId,requester.principalType,requester.principalId,
      proposal.inputSchemaVersion,missionInputJson,missionInputSha256,"plan-v1",validation.value.canonicalPlanJson,
      planSha256,proposal.policyVersion,proposal.deadlineEpochSeconds ?? null,input.idempotencyKey,now,now),
  ];

  for (const task of proposal.tasks) {
    const taskInputJson = canonicalMissionJson(task.input)!;
    const taskInputSha256 = await sha256Hex(taskInputJson);
    const taskId = taskIds[task.taskKey];
    statements.push(db.prepare(
      `INSERT INTO agent_tasks
       (task_id,mission_id,parent_task_id,task_key,assigned_agent_id,required_capability_id,tenant_id,
        resource_type,resource_id,operation,policy_version,input_json,input_sha256,output_schema_version,
        status,attempt_number,max_attempts,not_before_epoch_seconds,deadline_epoch_seconds,
        current_dispatch_id,current_lease_id,idempotency_key,created_at_epoch_seconds,updated_at_epoch_seconds,input_schema_version)
       VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,'queued',0,?,?,?,NULL,NULL,?,?,?,?)`,
    ).bind(taskId,input.missionId,task.taskKey,task.assignedAgentId,task.requiredCapabilityId,requester.tenantId,
      task.resourceType,task.resourceId,task.operation,task.policyVersion,taskInputJson,taskInputSha256,
      task.outputSchemaVersion,task.maxAttempts,task.notBeforeEpochSeconds,task.deadlineEpochSeconds ?? null,
      input.idempotencyKey+":task:"+task.taskKey,now,now,task.inputSchemaVersion));
  }

  for (const task of proposal.tasks) {
    task.dependsOn.forEach((dependency, dependencyOrder) => {
      statements.push(db.prepare(
        "INSERT INTO agent_task_dependencies (mission_id,task_id,depends_on_task_id,dependency_order,created_at_epoch_seconds) VALUES (?,?,?,?,?)",
      ).bind(input.missionId,taskIds[task.taskKey],taskIds[dependency],dependencyOrder,now));
    });
  }

  for (const task of proposal.tasks) {
    const taskId = taskIds[task.taskKey];
    const details = JSON.stringify({ missionId: input.missionId, taskKey: task.taskKey, planSha256 });
    const evidenceSha256 = await sha256Hex(details);
    statements.push(db.prepare(
      `INSERT INTO agent_task_events
       (event_id,task_id,from_status,to_status,reason_code,actor_principal_type,actor_principal_id,
        evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds)
       VALUES (?,?,NULL,'queued','mission_task_created',?,?,?,?,?,?)`,
    ).bind(crypto.randomUUID(),taskId,requester.principalType,requester.principalId,evidenceSha256,details,
      input.idempotencyKey+":event:"+task.taskKey,now));
  }

  try {
    const batch = await db.batch(statements);
    if (!Array.isArray(batch) || batch.length !== statements.length ||
        batch.some(result => result.success !== true) ||
        batch.some(result => (result.meta?.changes ?? 0) !== 1)) {
      return { status: "conflict" };
    }
  } catch {
    const raced = await db.prepare(
      "SELECT mission_id,tenant_id,requester_principal_type,requester_principal_id,input_sha256,plan_sha256 FROM agent_missions WHERE idempotency_key=? LIMIT 1",
    ).bind(input.idempotencyKey).first<{
      mission_id: string; tenant_id: string; requester_principal_type: string;
      requester_principal_id: string; input_sha256: string; plan_sha256: string;
    }>();
    if (raced && raced.mission_id === input.missionId && raced.tenant_id === requester.tenantId &&
        raced.requester_principal_type === requester.principalType &&
        raced.requester_principal_id === requester.principalId &&
        raced.input_sha256 === missionInputSha256 && raced.plan_sha256 === planSha256) {
      const rows = await db.prepare("SELECT task_key,task_id FROM agent_tasks WHERE mission_id=? ORDER BY task_key")
        .bind(input.missionId).all<{task_key:string;task_id:string}>();
      if (rows.success !== true || !Array.isArray(rows.results)) return { status: "conflict" };
      const taskIds = mapPersistedTaskIds(rows.results, proposal.tasks.map(task => task.taskKey));
      if (!taskIds) return { status: "conflict" };
      return {
        status: "already_exists", missionId: input.missionId, taskIds, planSha256,
      };
    }
    return { status: "conflict" };
  }

  return { status: "created", missionId: input.missionId, taskIds, planSha256 };
}
