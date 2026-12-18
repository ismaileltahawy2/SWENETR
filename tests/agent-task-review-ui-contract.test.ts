import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const routeSource=readFileSync(join(import.meta.dir,"../src/routes/agent-approvals.tsx"),"utf8");
const apiSource=readFileSync(join(import.meta.dir,"../src/lib/api/agent-control-plane.functions.ts"),"utf8");

const inboxServiceSource=readFileSync(
  join(import.meta.dir,"../src/lib/agents/read-agent-task-review-inbox.server.ts"),"utf8",
);
const detailServiceSource=readFileSync(
  join(import.meta.dir,"../src/lib/agents/read-agent-task-reconciliation-review-detail.server.ts"),"utf8",
);

const resolutionServiceSource=readFileSync(
  join(import.meta.dir,"../src/lib/agents/resolve-agent-task-review-from-snapshot.server.ts"),"utf8",
);

const reconciliationInvalidationMigration=readFileSync(
  join(import.meta.dir,"../migrations/0209_agent_reconciliation_evidence_invalidation.sql"),"utf8",
);
const reviewResolutionMigration=readFileSync(
  join(import.meta.dir,"../migrations/0210_agent_task_review_requires_persisted_reconciliation.sql"),"utf8",
);

describe("read-only quarantined task review UI contract", () => {
  test("enforces task-to-mission tenant consistency in both reviewer read paths", () => {
    expect(inboxServiceSource).toContain("AND t.tenant_id=m.tenant_id");
    expect(detailServiceSource).toContain("AND t.tenant_id=m.tenant_id");
    expect(inboxServiceSource).toContain("g.tenant_id=m.tenant_id");
    expect(detailServiceSource).toContain("grant_row.tenant_id=m.tenant_id");
  });

  test("rejects task-to-mission tenant mismatch before resolving a review", () => {
    expect(resolutionServiceSource).toContain("t.tenant_id,m.tenant_id AS mission_tenant_id");
    expect(resolutionServiceSource).toContain("task.tenant_id !== task.mission_tenant_id");
    expect(resolutionServiceSource).toContain("task.tenant_id !== reviewer.tenantId");
  });

  test("preserves the ready-to-review, invalidated, then resolved transition sequence", () => {
    const insertResolution=resolutionServiceSource.indexOf("INSERT INTO agent_task_review_resolutions");
    const terminalTaskUpdate=resolutionServiceSource.indexOf("UPDATE agent_tasks SET status=?");
    const resolveCase=resolutionServiceSource.indexOf("UPDATE agent_task_reconciliation_cases");
    expect(insertResolution).toBeGreaterThanOrEqual(0);
    expect(terminalTaskUpdate).toBeGreaterThan(insertResolution);
    expect(resolveCase).toBeGreaterThan(terminalTaskUpdate);
    expect(reviewResolutionMigration).toContain("c.status='ready_for_review'");
    expect(reconciliationInvalidationMigration).toContain("AFTER UPDATE OF status,input_sha256,updated_at_epoch_seconds,policy_version ON agent_tasks");
    expect(reconciliationInvalidationMigration).toContain("SET status='blocked'");
    expect(resolutionServiceSource).toContain("AND status='blocked'");
    expect(resolutionServiceSource).toContain("batch.length !== 5");
    expect(reviewResolutionMigration).toContain("NEW.status='resolved'");
  });

  test("uses only the authenticated read-only detail server function", () => {
    expect(routeSource).toContain("readMyAgentTaskReviewDetail");
    expect(routeSource).toContain("openTaskReviewDetail");
    expect(routeSource).not.toContain("resolveAgentTaskReviewFromSnapshot");
    expect(routeSource).not.toContain("resolveAgentTaskReview(");
    expect(apiSource).toContain("export const readMyAgentTaskReviewDetail");
    expect(apiSource).not.toContain("resolveAgentTaskReviewFromSnapshot");
  });

  test("surfaces temporary inbox and detail read conflicts instead of silently treating them as empty", () => {
    expect(routeSource).toContain('taskReviewInbox.status !== "available"');
    expect(routeSource).toContain('taskReviewInbox.status === "conflict"');
    expect(routeSource).toContain('taskReviewInbox.status === "not_authorized"');
    expect(routeSource).toContain('result.status === "conflict"');
    expect(inboxServiceSource).toContain('return { status: "conflict" };');
    expect(detailServiceSource).toContain('return { status: "conflict" };');
  });

  test("task detail panel contains no task decision or execution controls", () => {
    const start=routeSource.indexOf("{taskReviewDetail && (");
    expect(start).toBeGreaterThanOrEqual(0);
    const end=routeSource.indexOf("</section>",start);
    expect(end).toBeGreaterThan(start);
    const panel=routeSource.slice(start,end);
    expect(panel).toContain("للقراءة فقط");
    expect(panel).toContain("لا يتوفر من هذه الشاشة أي إجراء");
    expect(panel).not.toContain("<button");
    expect(panel).not.toContain("onClick=");
    expect(panel).not.toContain("resolveAgentTaskReview");
    expect(panel).not.toContain("dispatchAgentTask");
    expect(panel).not.toContain("requestAgentMissionCancellation");
  });

  test("detail API derives reviewer identity from the server session", () => {
    const start=apiSource.indexOf("export const readMyAgentTaskReviewDetail");
    expect(start).toBeGreaterThanOrEqual(0);
    const handler=apiSource.slice(start);
    expect(handler).toContain("requireAuthenticatedAgentReviewer()");
    expect(handler).toContain("authenticated: true");
    expect(handler).toContain("userId: reviewerId");
    expect(handler).not.toContain("userId: data.");
  });
});
