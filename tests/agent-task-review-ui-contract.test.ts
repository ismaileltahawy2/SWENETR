import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const routeSource=readFileSync(join(import.meta.dir,"../src/routes/agent-approvals.tsx"),"utf8");
const apiSource=readFileSync(join(import.meta.dir,"../src/lib/api/agent-control-plane.functions.ts"),"utf8");

describe("read-only quarantined task review UI contract", () => {
  test("uses only the authenticated read-only detail server function", () => {
    expect(routeSource).toContain("readMyAgentTaskReviewDetail");
    expect(routeSource).toContain("openTaskReviewDetail");
    expect(routeSource).not.toContain("resolveAgentTaskReviewFromSnapshot");
    expect(routeSource).not.toContain("resolveAgentTaskReview(");
    expect(apiSource).toContain("export const readMyAgentTaskReviewDetail");
    expect(apiSource).not.toContain("resolveAgentTaskReviewFromSnapshot");
  });

  test("task detail panel contains no task decision or execution controls", () => {
    const start=routeSource.indexOf("{taskReviewDetail && (");
    expect(start).toBeGreaterThanOrEqual(0);
    const end=routeSource.indexOf("</section>",start);
    expect(end).toBeGreaterThan(start);
    const panel=routeSource.slice(start,end);
    expect(panel).toContain("للقراءة فقط");
    expect(panel).not.toContain("<button");
    expect(panel).not.toContain("اعتماد");
    expect(panel).not.toContain("رفض");
    expect(panel).not.toContain("إعادة تشغيل");
    expect(panel).not.toContain("إلغاء المهمة");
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
