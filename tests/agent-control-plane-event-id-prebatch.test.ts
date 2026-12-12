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
    ["export const decideOwnerAgentEffectApproval", "let approvalId:string;", "try { approvalId=uuid(); } catch {", "const evidence = JSON.stringify({"],
    ["export const grantAgentHumanReviewer", "let grantId:string;", "try { grantId=uuid(); } catch {", "const details=JSON.stringify({"],
    ["export const decideAgentHumanEffectApproval", "let approvalId:string;", "try { approvalId=uuid(); } catch {", "const details=JSON.stringify({"],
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
