import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const source = readFileSync(
  new URL("../src/lib/api/agent-control-plane.functions.ts", import.meta.url),
  "utf8",
);

function section(start: string, end: string) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  expect(from).toBeGreaterThanOrEqual(0);
  expect(to).toBeGreaterThan(from);
  return source.slice(from, to);
}

test("agent audit statement builders consume caller-prepared IDs and never generate IDs internally", () => {
  const ordinary = section("async function auditStatement(", "const agentDraftInput");
  const conditional = section("async function conditionalAuditStatement(", "export const changeAgentLifecycle");
  expect(ordinary).toContain("eventId: string");
  expect(ordinary).toContain(".bind(\n      eventId,");
  expect(ordinary).not.toContain("uuid()");
  expect(conditional).toContain("eventId: string");
  expect(conditional).toContain(".bind(\n      eventId,");
  expect(conditional).not.toContain("uuid()");
});

test("agent and capability draft IDs are guarded before preparing state and audit writes", () => {
  for (const [start, idBlock, firstWrite, auditBind] of [
    [
      "export const createAgentDraft",
      "let agentId:string,auditEventId:string;",
      "const statements = [",
      "data.idempotencyKey,\n        auditEventId",
    ],
    [
      "export const createCapabilityDraft",
      "let capabilityId:string,auditEventId:string;",
      "const statements = [",
      "data.idempotencyKey,\n        auditEventId",
    ],
  ] as const) {
    const from = source.indexOf(start);
    const next = source.indexOf("export const ", from + start.length);
    const handler = source.slice(from, next);
    const ids = handler.indexOf(idBlock);
    const guard = handler.indexOf("catch {", ids);
    const writes = handler.indexOf(firstWrite, ids);
    expect(ids).toBeGreaterThanOrEqual(0);
    expect(guard).toBeGreaterThan(ids);
    expect(writes).toBeGreaterThan(guard);
    expect(handler.slice(ids, writes)).toContain("return {ok:false as const");
    expect(handler).toContain(auditBind);
  }
});

test("agent and capability lifecycle/grant audit IDs are guarded and passed to conditional audit writers", () => {
  const cases = [
    ["export const changeAgentLifecycle", "auditEventId=uuid();", "const update = db.prepare(", "data.idempotencyKey,\n      auditEventId"],
    ["export const changeCapabilityStatus", "auditEventId=uuid();", "const update = db.prepare(", "data.idempotencyKey,\n      auditEventId"],
    ["export const issueAgentCapabilityGrant", "auditEventId=uuid();", "const details = {", "data.idempotencyKey,\n      auditEventId"],
    ["export const revokeAgentCapabilityGrant", "auditEventId=uuid();", "const update = db.prepare(", 'data.idempotencyKey + ":audit",\n      auditEventId'],
  ] as const;
  for (const [start, idGeneration, afterGuard, passedId] of cases) {
    const from = source.indexOf(start);
    const next = source.indexOf("export const ", from + start.length);
    const handler = source.slice(from, next > from ? next : undefined);
    const generated = handler.indexOf(idGeneration);
    const nextStep = handler.indexOf(afterGuard, generated);
    expect(generated).toBeGreaterThanOrEqual(0);
    expect(nextStep).toBeGreaterThan(generated);
    expect(handler.slice(generated, nextStep)).toContain("catch {");
    expect(handler.slice(generated, nextStep)).toContain("return {ok:false as const");
    expect(handler).toContain(passedId);
  }
});

test("owner and delegated human approval primary IDs fail closed before approval persistence", () => {
  const cases = [
    ["export const decideOwnerAgentEffectApproval", "let approvalId:string,auditEventId:string;", "try {\n      approvalId=uuid();", "const evidence = JSON.stringify({"],
    ["export const grantAgentHumanReviewer", "let grantId:string,auditEventId:string;", "try {\n      grantId=uuid();", "const details=JSON.stringify({"],
    ["export const decideHumanAgentEffectApproval", "let approvalId:string,auditEventId:string;", "try {\n      approvalId=uuid();", "const details=JSON.stringify({"],
  ] as const;
  for (const [start, declaration, guard, nextStep] of cases) {
    const from = source.indexOf(start);
    const next = source.indexOf("export const ", from + start.length);
    const handler = source.slice(from, next > from ? next : undefined);
    const declared = handler.indexOf(declaration);
    const guarded = handler.indexOf(guard, declared);
    const after = handler.indexOf(nextStep, guarded);
    expect(declared).toBeGreaterThanOrEqual(0);
    expect(guarded).toBeGreaterThan(declared);
    expect(after).toBeGreaterThan(guarded);
    expect(handler.slice(guarded, after)).toContain("return {status:\"unavailable\" as const}");
  }
});


test("owner approval allocates its audit event ID before building the decision batch", () => {
  const start = source.indexOf("export const decideOwnerAgentEffectApproval");
  const end = source.indexOf("export const revokeOwnerAgentEffectApproval", start);
  const handler = source.slice(start, end);
  const ids = handler.indexOf("let approvalId:string,auditEventId:string;");
  const auditId = handler.indexOf("auditEventId=uuid();", ids);
  const batch = handler.indexOf("db.batch([", auditId);
  expect(ids).toBeGreaterThanOrEqual(0);
  expect(auditId).toBeGreaterThan(ids);
  expect(batch).toBeGreaterThan(auditId);
  expect(handler).toContain('.bind(auditEventId,actorId,"agent.effect_approval_"+data.decision');
  expect(handler.slice(batch)).not.toContain('.bind(uuid(),actorId,"agent.effect_approval_"');
});

test("owner approval revocation prepares both append-only event IDs before its D1 batch", () => {
  const start = source.indexOf("export const revokeOwnerAgentEffectApproval");
  const end = source.indexOf("const humanReviewerGrantInput", start);
  const handler = source.slice(start, end);
  const ids = handler.indexOf("let approvalRevocationEventId:string,auditEventId:string;");
  const firstId = handler.indexOf("approvalRevocationEventId=uuid();", ids);
  const secondId = handler.indexOf("auditEventId=uuid();", firstId);
  const batch = handler.indexOf("db.batch([", secondId);
  expect(ids).toBeGreaterThanOrEqual(0);
  expect(firstId).toBeGreaterThan(ids);
  expect(secondId).toBeGreaterThan(firstId);
  expect(batch).toBeGreaterThan(secondId);
  expect(handler).toContain(".bind(approvalRevocationEventId,effect.approval_id");
  expect(handler).toContain(".bind(auditEventId,actorId,effect.effect_id");
  expect(handler.slice(batch)).not.toContain(".bind(uuid(),");
});

test("reviewer grant creation prepares its audit ID with the grant ID before D1 statements", () => {
  const start = source.indexOf("export const grantAgentHumanReviewer");
  const end = source.indexOf("export const revokeAgentHumanReviewerGrant", start);
  const handler = source.slice(start, end);
  const ids = handler.indexOf("let grantId:string,auditEventId:string;");
  const auditId = handler.indexOf("auditEventId=uuid();", ids);
  const batch = handler.indexOf("db.batch([", auditId);
  expect(ids).toBeGreaterThanOrEqual(0);
  expect(auditId).toBeGreaterThan(ids);
  expect(batch).toBeGreaterThan(auditId);
  expect(handler).toContain(".bind(auditEventId,actorId,grantId,details,payloadHash");
  expect(handler.slice(batch)).not.toContain(".bind(uuid(),");
});

test("reviewer grant revocation prepares both event IDs before D1 batch construction", () => {
  const start = source.indexOf("export const revokeAgentHumanReviewerGrant");
  const end = source.indexOf("const humanEffectApprovalInput", start);
  const handler = source.slice(start, end);
  const ids = handler.indexOf("let reviewerRevocationEventId:string,auditEventId:string;");
  const firstId = handler.indexOf("reviewerRevocationEventId=uuid();", ids);
  const secondId = handler.indexOf("auditEventId=uuid();", firstId);
  const batch = handler.indexOf("db.batch([", secondId);
  expect(ids).toBeGreaterThanOrEqual(0);
  expect(firstId).toBeGreaterThan(ids);
  expect(secondId).toBeGreaterThan(firstId);
  expect(batch).toBeGreaterThan(secondId);
  expect(handler).toContain(".bind(reviewerRevocationEventId,data.grantId");
  expect(handler).toContain(".bind(auditEventId,actorId,data.grantId");
  expect(handler.slice(batch)).not.toContain(".bind(uuid(),");
});

test("delegated human approval prepares the audit event ID with its approval ID before D1 writes", () => {
  const start = source.indexOf("export const decideHumanAgentEffectApproval");
  const end = source.indexOf("export const listHumanAgentApprovalQueue", start);
  const handler = source.slice(start, end);
  const ids = handler.indexOf("let approvalId:string,auditEventId:string;");
  const auditId = handler.indexOf("auditEventId=uuid();", ids);
  const batch = handler.indexOf("db.batch([", auditId);
  expect(ids).toBeGreaterThanOrEqual(0);
  expect(auditId).toBeGreaterThan(ids);
  expect(batch).toBeGreaterThan(auditId);
  expect(handler).toContain('.bind(auditEventId,actorId,"agent.effect_human_approval_"+data.decision');
  expect(handler.slice(batch)).not.toContain('.bind(uuid(),actorId,"agent.effect_human_approval_"');
});
