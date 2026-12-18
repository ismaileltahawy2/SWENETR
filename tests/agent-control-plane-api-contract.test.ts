import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const api = readFileSync(
  join(import.meta.dir, "../src/lib/api/agent-control-plane.functions.ts"),
  "utf8",
);
const responseCache = readFileSync(
  join(import.meta.dir, "../src/lib/server/response-cache.server.ts"),
  "utf8",
);
const page = readFileSync(join(import.meta.dir, "../src/routes/agents.tsx"), "utf8");
const reviewerPage = readFileSync(join(import.meta.dir, "../src/routes/agent-approvals.tsx"), "utf8");
const taskReviewService = readFileSync(join(import.meta.dir, "../src/lib/agents/resolve-agent-task-review.server.ts"), "utf8");
const noApprovalAuthorization = readFileSync(join(import.meta.dir, "../src/lib/agents/authorize-no-approval-agent-effect.server.ts"), "utf8");
const scheduledMissionRecovery = readFileSync(join(import.meta.dir, "../src/lib/agents/run-scheduled-mission-recovery.server.ts"), "utf8");
const taskReviewInbox = readFileSync(join(import.meta.dir, "../src/lib/agents/read-agent-task-review-inbox.server.ts"), "utf8");
const missionDraft = readFileSync(join(import.meta.dir, "../src/lib/agents/create-agent-mission.server.ts"), "utf8");
const cancellationDecision = readFileSync(join(import.meta.dir, "../src/lib/agents/decide-agent-mission-cancellation.server.ts"), "utf8");

describe("agent control-plane API boundary", () => {
  test("all owner and reviewer GET APIs are private and non-cacheable", () => {
    const endpoints = [
      "getAgentControlPlaneOverview",
      "listHumanAgentApprovalQueue",
      "readHumanAgentApprovalDetail",
      "listAgentHumanReviewerGrants",
      "listMyAgentReviewNotifications",
      "getAgentRuntimeHealth",
      "listMyAgentTaskReviewInbox",
      "readMyAgentTaskReviewDetail",
      "listAgentVerifierSecretQuarantine",
      "inspectAgentEnvelopeRootKeyRetirementStatus",
      "listConfiguredAgentEnvelopeRetiringRootKeyIds",
    ];
    for (const endpoint of endpoints) {
      const start = api.indexOf("export const " + endpoint);
      const next = api.indexOf("\nexport const ", start + 1);
      const handler = api.slice(start, next < 0 ? api.length : next);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(handler).toContain("setPrivateNoStore()");
    }
    expect(responseCache).toContain('setResponseHeader("Cache-Control", "private, no-store")');
    expect(responseCache).toContain('setResponseHeader("Pragma", "no-cache")');
  });

  test("all owner and reviewer agent mutations are private and non-cacheable", () => {
    const endpoints = [
      "createAgentDraft",
      "createCapabilityDraft",
      "changeAgentLifecycle",
      "changeCapabilityStatus",
      "issueAgentCapabilityGrant",
      "revokeAgentCapabilityGrant",
      "decideOwnerAgentEffectApproval",
      "revokeOwnerAgentEffectApproval",
      "grantAgentHumanReviewer",
      "revokeAgentHumanReviewerGrant",
      "decideHumanAgentEffectApproval",
      "markMyAgentReviewNotificationRead",
      "revokeAgentWorkloadCredential",
      "revokeAgentVerifierCredential",
      "provisionAgentVerifierCredential",
      "retryAgentVerifierSecretQuarantineCleanup",
    ];
    for (const endpoint of endpoints) {
      const start = api.indexOf("export const " + endpoint);
      const next = api.indexOf("\nexport const ", start + 1);
      const handler = api.slice(start, next < 0 ? api.length : next);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(handler).toContain("setPrivateNoStore()");
    }
  });

  test("rejects cross-origin submissions on every agent control-plane POST mutation", () => {
    const endpoints = [
      "createAgentDraft",
      "createCapabilityDraft",
      "changeAgentLifecycle",
      "changeCapabilityStatus",
      "issueAgentCapabilityGrant",
      "revokeAgentCapabilityGrant",
      "decideOwnerAgentEffectApproval",
      "revokeOwnerAgentEffectApproval",
      "grantAgentHumanReviewer",
      "revokeAgentHumanReviewerGrant",
      "decideHumanAgentEffectApproval",
      "markMyAgentReviewNotificationRead",
      "revokeAgentWorkloadCredential",
      "revokeAgentVerifierCredential",
      "provisionAgentVerifierCredential",
      "retryAgentVerifierSecretQuarantineCleanup",
    ];
    for (const endpoint of endpoints) {
      const start = api.indexOf("export const " + endpoint);
      const next = api.indexOf("\nexport const ", start + 1);
      const handler = api.slice(start, next < 0 ? api.length : next);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(handler).toMatch(/createServerFn\(\{\s*method:\s*"POST"\s*\}\)/);
      expect(handler).toContain("requireSameOriginRequest()");
      expect(handler).toContain("setPrivateNoStore()");
    }
    const identityContext = readFileSync(
      join(import.meta.dir, "../src/lib/server/identity-context.server.ts"),
      "utf8",
    );
    expect(identityContext).toContain('getRequestHeader("origin")');
    expect(identityContext).toContain('getRequestHeader("referer")');
    expect(identityContext).toContain('getRequestHeader("sec-fetch-site")');
    expect(identityContext).toContain("isSameOriginRequest(");
  });

  test("uses the short-lived bearer expiry rather than the long-lived credential expiry", () => {
    expect(api).toContain("bearerExpiresAtEpochSeconds: issued.bearerExpiresAtEpochSeconds");
    expect(page).toContain("setVerifierTokenExpiry(result.bearerExpiresAtEpochSeconds)");
    expect(page).not.toContain("setVerifierTokenExpiry(result.expiresAtEpochSeconds)");
  });

  test("automatically clears an expired one-time verifier bearer from the owner page", () => {
    expect(page).toContain("verifierTokenExpiry * 1000 - Date.now()");
    expect(page).toContain("window.setTimeout");
    expect(page).toContain("window.clearTimeout(timeoutId)");
    expect(page).toContain('window.addEventListener("pagehide", clearOneTimeToken)');
    expect(page).toContain('window.removeEventListener("pagehide", clearOneTimeToken)');
    expect(page).toContain("setOneTimeVerifierToken(null)");
    expect(page).toContain("setVerifierTokenExpiry(null)");
  });

  test("refreshes verifier quarantine state with the other owner overview data", () => {
    const start = page.indexOf("async function refreshOverview()");
    const end = page.indexOf("\n  }", start);
    const refresh = page.slice(start, end);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(refresh).toContain("[result, grantResult, healthResult, quarantineResult]");
    expect(refresh).toContain("listAgentVerifierSecretQuarantine()");
    expect(refresh).toContain("setVerifierQuarantine(quarantineResult.quarantinedSecrets)");
  });
  test("exposes workload revocation only through the configured owner session", () => {
    const start = api.indexOf("export const revokeAgentWorkloadCredential");
    const handler = api.slice(start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(handler).toContain("requireSameOriginRequest()");
    expect(handler).toContain("await requireConfiguredOwner()");
    const identityContext = readFileSync(join(import.meta.dir, "../src/lib/server/identity-context.server.ts"), "utf8");
    expect(identityContext).toContain("isSameOriginRequest(");
    expect(handler).toContain("new D1AgentWorkloadSecretEnvelopeDeleter(db)");
    expect(handler).toContain("actorUserId,");
    expect(handler).not.toContain("data.actorUserId");
    expect(handler).not.toContain("data.ownerUserId");
    expect(handler).toContain("revokeWorkloadCredential(db");
  });

  test("exposes verifier bearer issuance only through owner authentication and one-time response", () => {
    const start = api.indexOf("export const provisionAgentVerifierCredential");
    const handler = api.slice(start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(api).toContain('import { getRequestHeader } from "@tanstack/react-start/server"');
    expect(api).toContain('import { setPrivateNoStore } from "../server/response-cache.server"');
    expect(handler).toContain("setPrivateNoStore()");
    expect(handler.indexOf("setPrivateNoStore()")).toBeLessThan(handler.indexOf("await provisionVerifierCredential("));
    expect(handler).toContain("requireSameOriginRequest()");
    expect(handler).toContain("await requireConfiguredOwner()");
    expect(handler.indexOf("requireSameOriginRequest()")).toBeLessThan(handler.indexOf("await requireConfiguredOwner()"));
    expect(handler.indexOf("await requireConfiguredOwner()")).toBeLessThan(handler.indexOf("bindings()"));
    expect(handler.indexOf("await requireConfiguredOwner()")).toBeLessThan(handler.indexOf("await createAgentVerifierSecretEnvelopeStore(db, env)"));
    expect(handler).toContain("await createAgentVerifierSecretEnvelopeStore(db, env)");
    expect(handler).toContain("provisionVerifierCredential(db, secretStore");
    expect(handler).toContain('issuer: "swenetr-agent-verifier-issuer"');
    expect(handler).toContain('audience: "swenetr-agent-effect-verification"');
    expect(handler).toContain("bearerToken: issued.bearerToken");
    expect(handler).toContain('delivery: "one_time_owner_response"');
    expect(handler).not.toContain("data.actorUserId");
    expect(handler).not.toContain("console.");
  });

  test("keeps verifier secret quarantine listing and cleanup recovery owner-only", () => {
    const listStart = api.indexOf("export const listAgentVerifierSecretQuarantine");
    const retryStart = api.indexOf("export const retryAgentVerifierSecretQuarantineCleanup");
    const listHandler = api.slice(listStart, retryStart);
    const retryHandler = api.slice(retryStart);
    expect(listStart).toBeGreaterThanOrEqual(0);
    expect(retryStart).toBeGreaterThan(listStart);
    expect(listHandler).toContain("await requireConfiguredOwner()");
    expect(listHandler).toContain("WHERE status='pending'");
    expect(listHandler).not.toContain("credential_reference");
    expect(retryHandler).toContain("requireSameOriginRequest()");
    expect(retryHandler).toContain("await requireConfiguredOwner()");
    expect(retryHandler).toContain("WHERE verifier_id=? AND verifier_version=? AND credential_version=? AND status='pending'");
    expect(retryHandler).not.toContain("credentialReference: data.");
    expect(retryHandler).toContain("new D1AgentVerifierSecretEnvelopeDeleter(db)");
    expect(retryHandler).toContain("retryVerifierSecretCleanup(");
    expect(page).toContain("verifierQuarantine.map");
    expect(page).not.toContain("credential_reference");
    expect(page).toContain("إعادة محاولة الحذف");
  });

  test("exposes verifier credential revocation only through the owner session and same-origin boundary", () => {
    const start = api.indexOf("export const revokeAgentVerifierCredential");
    const handler = api.slice(start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(handler).toContain("requireSameOriginRequest()");
    expect(handler).toContain("await requireConfiguredOwner()");
    expect(handler).toContain("new D1AgentVerifierSecretEnvelopeDeleter(db)");
    expect(handler).toContain("revokeVerifierCredential(db");
    expect(handler).toContain("actorUserId,");
    expect(handler).not.toContain("data.actorUserId");
    expect(handler).not.toContain("data.ownerUserId");
    expect(api).toContain("verifierCredentials: verifierCredentials.results ?? []");
    expect(api).toContain("FROM agent_verifier_credentials c");
  });

  test("derives owner authority from a live server-side session and protected owner binding", () => {
    expect(api).toContain("SWENETR_OWNER_USER_ID");
    expect(api).toContain("getRequestHeader(\"cookie\")");
    expect(api).toContain("sessions s JOIN users u");
    expect(api).toContain("s.expires_at>datetime('now')");
    expect(api).toContain("u.id=?");
    expect(api).not.toContain("ownerUserId: z.string()");
    expect(api).not.toContain("isOwner: z.boolean()");
  });

  test("writes draft definitions and audit evidence in one D1 batch", () => {
    expect(api).toContain("VALUES (?,?,?,?,?,?,'draft',?,?,?)");
    expect(api).toContain("status) VALUES (?,?,?,?,?,?,?,?,'draft')");
    expect(api.match(/await db\.batch\(statements\)/g)).toHaveLength(2);
    expect(api).toContain("agent.draft_created");
    expect(api).toContain("agent.capability_draft_created");
    expect(api).toContain("INSERT INTO agent_audit_events");
  });


  test("binds owner and tenant-human approval decisions and recovery to the exact effect ID", () => {
    const ownerStart = api.indexOf("export const decideOwnerAgentEffectApproval");
    const humanStart = api.indexOf("export const decideHumanAgentEffectApproval");
    const humanQueueStart = api.indexOf("export const listHumanAgentApprovalQueue");
    const owner = api.slice(ownerStart, api.indexOf("const effectApprovalRevocationInput", ownerStart));
    const human = api.slice(humanStart, humanQueueStart);

    expect(ownerStart).toBeGreaterThanOrEqual(0);
    expect(humanStart).toBeGreaterThan(ownerStart);
    expect(humanQueueStart).toBeGreaterThan(humanStart);
    expect(owner).toContain("(approval_id,effect_id,requester_principal_type");
    expect(owner).toContain(".bind(approvalId,effect.effect_id,effect.workload_id");
    expect(owner).toContain("prior.effect_id !== effect.effect_id");
    expect(human).toContain("(approval_id,effect_id,requester_principal_type");
    expect(human).toContain(".bind(approvalId,effect.effect_id,effect.workload_id");
    expect(human).toContain("prior.effect_id!==effect.effect_id");
    expect(human).toContain("approval.effect_id=e.effect_id");
    expect(human).toContain("WHERE approval.effect_id=?");
    expect(human).toContain(").bind(effect.effect_id).first<{");
    expect(human).toContain("existingDecision.effect_id!==effect.effect_id");
    expect(human).not.toContain("WHERE approval.effect_sha256=?");
  });

  test("no-approval authorization excludes exact-effect approvals and ambiguous legacy digest approvals only", () => {
    const start = noApprovalAuthorization.indexOf("(SELECT COUNT(*) FROM agent_approval_records approval");
    const end = noApprovalAuthorization.indexOf("AS approval_count", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const approvalCount = noApprovalAuthorization.slice(start, end);
    expect(approvalCount).toContain("approval.effect_id=e.effect_id");
    expect(approvalCount).toContain("approval.effect_id IS NULL AND approval.effect_sha256=e.effect_sha256");
    expect(approvalCount).not.toContain("WHERE approval.effect_sha256=e.effect_sha256)");
  });

  test("routes lifecycle changes through database guards and append-only audit evidence", () => {
    expect(api).toContain("export const changeAgentLifecycle");
    expect(api).toContain("export const changeCapabilityStatus");
    expect(api).toContain("WHERE changes()=1");
    expect(api).toContain("agent.lifecycle_changed");
    expect(api).toContain("agent.capability_status_changed");
    expect(api).toContain("db.batch([update,audit])");
  });

  test("exposes aggregate runtime health only after configured-owner authentication", () => {
    const start=api.indexOf("export const getAgentRuntimeHealth");
    const end=api.indexOf("});",start);
    const healthHandler=api.slice(start,end);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(healthHandler).toContain("await requireConfiguredOwner()");
    expect(healthHandler).toContain("readAgentRuntimeHealth(requireDatabase()");
    expect(healthHandler).toContain("canReadAgentRuntimeHealth: true");
    expect(page).toContain("getAgentRuntimeHealth");
    expect(page).toContain("صحة تشغيل الوكلاء");
    expect(page).toContain("تحديث المؤشرات");
    expect(page).toContain("لا تمثل فحصاً حياً");
  });

  test("keeps runtime health strictly aggregate, owner-gated, and read-only", () => {
    const health = readFileSync(
      join(import.meta.dir, "../src/lib/agents/read-agent-runtime-health.server.ts"),
      "utf8",
    );
    expect(health).toContain("reader.authenticated !== true");
    expect(health).toContain("reader.canReadAgentRuntimeHealth !== true");
    expect(health).toContain("SELECT COUNT(*)");
    expect(health).toContain("repeated_failure_agents");
    expect(health).not.toMatch(/INSERT INTO|UPDATE agent_|DELETE FROM|db\.batch\(/i);
    expect(health).not.toContain("task_id:");
    expect(health).not.toContain("tenant_id:");
    expect(health).not.toContain("credential_reference");
    expect(health).not.toContain("bearer_token");
    expect(health).not.toContain("private_key");
  });

  test("keeps credentials out of the owner overview and UI", () => {
    const overviewStart = api.indexOf("export const getAgentControlPlaneOverview");
    const overviewEnd = api.indexOf("\n/**", overviewStart + 1);
    const overview = api.slice(overviewStart, overviewEnd);
    expect(overviewStart).toBeGreaterThanOrEqual(0);
    expect(api).toContain("Never returns credential references or secret material");
    expect(overview).not.toContain("credential_reference");
    expect(overview).not.toContain("bearer_token");
    expect(overview).not.toContain("private_key");
    expect(overview).toContain("workloads: workloads.results ?? []");
    expect(overview).toContain("w.credential_version,w.status");
    expect(overview).not.toContain("credential_reference");
    expect(page).toContain("getAgentControlPlaneOverview");
    expect(page).toContain("createAgentDraft");
    expect(page).toContain("createCapabilityDraft");
    expect(page).toContain("changeAgentLifecycle");
    expect(page).toContain("changeCapabilityStatus");
    expect(page).toContain("هويات تشغيل الوكلاء");
    expect(page).toContain("overview.workloads.map");
    expect(page).toContain("overview.verifierCredentials.map");
    expect(page).toContain("provisionAgentVerifierCredential");
    expect(page).toContain("إصدار الرمز لمرة واحدة");
    expect(page).toContain("نسخ الرمز وإخفاؤه");
    expect(page).toContain("setOneTimeVerifierToken(null)");
    expect(page).toContain("revokeAgentVerifierCredential");
    expect(page).toContain("إبطال اعتماد المُحقِّق");
    expect(page).toContain("revokeAgentWorkloadCredential");
    expect(page).toContain("إلغاء الاعتماد");
    expect(page).toContain("window.confirm");
    expect(page).toContain("سيؤدي هذا الإجراء إلى إبطال اعتماد هوية التشغيل فوراً");
    expect(page).toContain("overview.recentGrants.map");
    expect(page).toContain("revokeAgentCapabilityGrant");
    expect(page).toContain("مسودة فقط");
    expect(page).not.toContain("credential_reference");
    expect(page).not.toContain("bearer_token");
  });

  test("exposes a read-only task-review inbox behind authenticated exact-scope reviewer authority", () => {
    expect(api).toContain("readAgentTaskReviewInbox");
    expect(api).toContain("export const listMyAgentTaskReviewInbox");
    const start = api.indexOf("export const listMyAgentTaskReviewInbox");
    const handler = api.slice(start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(handler).toContain("requireAuthenticatedAgentReviewer()");
    expect(handler).toContain("userId: reviewerId");
    expect(handler).toContain("{ limit: 50 }");
    expect(handler).not.toContain("resolveAgentTaskReview");
    expect(reviewerPage).toContain("listMyAgentTaskReviewInbox");
    expect(reviewerPage).toContain("المهام المعزولة للمراجعة البشرية");
    expect(reviewerPage).toContain("هذه المرحلة للقراءة فقط");
    expect(reviewerPage).not.toContain("resolveAgentTaskReview");
  });


  test("requires exact live reviewer grant scope for non-requester terminal task review", () => {
    expect(taskReviewService).toContain("FROM agent_reviewer_grants g");
    expect(taskReviewService).toContain("g.reviewer_user_id=? AND g.tenant_id=?");
    expect(taskReviewService).toContain("g.capability_id=? AND g.resource_type=? AND g.resource_id=?");
    expect(taskReviewService).toContain("g.operation=? AND g.policy_version=? AND g.status='active'");
    expect(taskReviewService).toContain("g.expires_at_epoch_seconds>?");
    expect(taskReviewService).toContain("c.approval_class='human'");
  });


  test("exposes cross-family root-key inspection only to the configured owner", () => {
    const start = api.indexOf("export const inspectAgentEnvelopeRootKeyRetirementStatus");
    const handler = api.slice(start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(handler).toContain('createServerFn({ method: "GET" })');
    expect(handler).toContain("await requireConfiguredOwner()");
    expect(handler).toContain("readAgentEnvelopeRetiringRootKeyIds(env)");
    expect(handler).toContain("configuredIdSet.has(id)");
    expect(handler).toContain("inspectAgentEnvelopeRootKeyRetirement(db, data.retiringRootKeyIds)");
    expect(handler).toContain("setPrivateNoStore()");
    expect(handler).toContain("allEligibleForRetirement");
    expect(handler).toContain('"read_only_inspection"');
    expect(handler).not.toMatch(/DELETE FROM|UPDATE .*root_key|rewrapBatch|retireRootKey/i);
    expect(page).toContain("inspectAgentEnvelopeRootKeyRetirementStatus");
    expect(page).toContain("فحص المراجع في الجدولين");
    expect(page).toContain("workloadEnvelopeCount");
    expect(page).toContain("verifierEnvelopeCount");
    expect(page).toContain("لا يغني عن اختبار القراءة بالمفتاح النشط");
  });


  test("lists configured retiring root-key IDs only to the configured owner", () => {
    const start = api.indexOf("export const listConfiguredAgentEnvelopeRetiringRootKeyIds");
    const handler = api.slice(start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(handler).toContain("await requireConfiguredOwner()");
    expect(handler).toContain("readAgentEnvelopeRetiringRootKeyIds(env)");
    expect(handler).toContain("setPrivateNoStore()");
    expect(handler).not.toContain("rootKeyBase64Url");
    expect(handler).not.toContain("previousRootKeys");
    expect(page).toContain("listConfiguredAgentEnvelopeRetiringRootKeyIds");
    expect(page).toContain("تحميل معرّفات المفاتيح القديمة المهيأة");
  });


  test("distinguishes a missing retiring-key binding from an empty configured map", () => {
    const start = api.indexOf("export const listConfiguredAgentEnvelopeRetiringRootKeyIds");
    const handler = api.slice(start);
    expect(handler).toContain("retiringKeyMapConfigured: Boolean(env.SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS)");
    expect(handler).toContain("activeRootKeyIdConfigured: Boolean(env.SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID)");
    expect(page).toContain("خريطة المفاتيح القديمة غير مهيأة");
    expect(page).toContain("إعداد المفتاح النشط غير مكتمل");
  });

  test("labels retirement inspection as a point-in-time observation rather than a lock", () => {
    expect(page).toContain("فحص رصدي لحظي وليس قفلاً ذرياً على عمليات الكتابة");
    expect(page).toContain("قد تتغير المراجع بعد ظهوره");
  });

  test("validates the active root-key Secrets Store read before returning retirement eligibility", () => {
    const start = api.indexOf("export const inspectAgentEnvelopeRootKeyRetirementStatus");
    const handler = api.slice(start);
    expect(handler).toContain("await createAgentVerifierSecretEnvelopeStore(db, env)");
    expect(handler.indexOf("await createAgentVerifierSecretEnvelopeStore(db, env)"))
      .toBeLessThan(handler.indexOf("inspectAgentEnvelopeRootKeyRetirement(db, data.retiringRootKeyIds)"));
    expect(handler).toContain("activeRootKeyBindingConfigured: Boolean(env.SWENETR_AGENT_ENVELOPE_ROOT_KEY)");
    expect(page).toContain("ربط Secrets Store للمفتاح النشط غير مهيأ");
  });

  test("validates active key readback before listing configured retiring IDs", () => {
    const start = api.indexOf("export const listConfiguredAgentEnvelopeRetiringRootKeyIds");
    const handler = api.slice(start);
    expect(handler.indexOf("await createAgentVerifierSecretEnvelopeStore(requireDatabase(), env)"))
      .toBeLessThan(handler.indexOf("readAgentEnvelopeRetiringRootKeyIds(env)"));
  });


  test("owner and reviewer access helpers fail closed and enforce separate verified-IP request ceilings", () => {
    const ownerStart = api.indexOf("async function requireConfiguredOwner()");
    const reviewerStart = api.indexOf("async function requireAuthenticatedAgentReviewer()");
    const ownerEnd = api.indexOf("/** Any authenticated user", ownerStart);
    const reviewerEnd = api.indexOf("async function sha256Hex", reviewerStart);
    const owner = api.slice(ownerStart, reviewerStart);
    const reviewer = api.slice(reviewerStart, reviewerEnd);
    expect(ownerStart).toBeGreaterThanOrEqual(0);
    expect(ownerEnd).toBeGreaterThan(ownerStart);
    expect(reviewerEnd).toBeGreaterThan(reviewerStart);
    for (const [helper, scope, limit] of [
      [owner, "agent-control-owner:", " > 60"],
      [reviewer, "agent-control-reviewer:", " > 120"],
    ] as const) {
      expect(helper).toContain("requestIp()");
      expect(helper).toContain("if (!ip)");
      expect(helper).toContain("digestKey(\"" + scope + "\" + row.id + \":\" + ip)");
      expect(helper).toContain("incrementRateLimit(requireDatabase(), rateKey)" + limit);
      expect(helper.indexOf("incrementRateLimit")).toBeGreaterThan(helper.indexOf("if (!row)"));
    }
  });

});

test("verified effect finalization SQL contains a real line separator", () => {
  const sql = readFileSync(
    join(import.meta.dir, "../src/lib/agents/commit-verified-agent-effect.server.ts"),
    "utf8",
  );
  expect(sql).not.toContain("\\n       agent.domain_key");
  expect(sql).toContain("agent.lifecycle_state AS agent_status,\n       agent.domain_key AS executor_independence_domain");
});

test("owner approval requires every authority lease to cover the complete effect lifetime", () => {
  const start = api.indexOf("export const decideOwnerAgentEffectApproval");
  const end = api.indexOf("const effectApprovalRevocationInput", start);
  const owner = api.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(owner).toContain("effect.lease_expires < effect.expires_at_epoch_seconds");
  expect(owner).toContain("effect.dispatch_expires < effect.expires_at_epoch_seconds");
  expect(owner).toContain("effect.workload_expires < effect.expires_at_epoch_seconds");
  expect(owner).toContain("effect.grant_expires < effect.expires_at_epoch_seconds");
  expect(owner).toContain("effect.policy_expires < effect.expires_at_epoch_seconds");
});

test("no-approval idempotent race recovery rechecks live authority before returning success", () => {
  const catchStart = noApprovalAuthorization.indexOf("    } catch {", noApprovalAuthorization.indexOf("const results = await db.batch"));
  const recovery = noApprovalAuthorization.slice(catchStart);
  expect(catchStart).toBeGreaterThanOrEqual(0);
  expect(recovery).toContain("const liveAfterRace = await db.prepare(");
  expect(recovery).toContain("if (raced && liveAfterRace?.valid === 1 &&");
  expect(recovery).toContain("raced.status===\"authorized\"");
});

test("scheduled mission recovery fails closed when D1 candidate selection is unconfirmed", () => {
  expect(scheduledMissionRecovery).toContain("candidates.success !== true || !Array.isArray(candidates.results)");
  expect(scheduledMissionRecovery).toContain("throw new Error(\"Scheduled mission recovery candidate selection was not confirmed by D1.\")");
});

test("agent control-plane list and overview reads reject unconfirmed D1 results", () => {
  const endpoints = [
    "getAgentControlPlaneOverview",
    "listHumanAgentApprovalQueue",
    "listAgentHumanReviewerGrants",
    "listMyAgentReviewNotifications",
    "listAgentVerifierSecretQuarantine",
    "retryAgentVerifierSecretQuarantineCleanup",
  ];
  for (const endpoint of endpoints) {
    const start = api.indexOf("export const " + endpoint);
    const next = api.indexOf("\\nexport const ", start + 1);
    const handler = api.slice(start, next < 0 ? api.length : next);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(handler).toContain("success !== true");
    expect(handler).toContain("Array.isArray(");
  }
  const overviewStart = api.indexOf("export const getAgentControlPlaneOverview");
  const overviewEnd = api.indexOf("\nexport const ", overviewStart + 1);
  const overview = api.slice(overviewStart, overviewEnd);
  expect(overview).toContain("reads.some(result => result.success !== true || !Array.isArray(result.results))");
});

test("human task review inbox does not convert D1 read failure into an empty inbox", () => {
  expect(taskReviewInbox).toContain("result.success !== true || !Array.isArray(result.results)");
  expect(taskReviewInbox).toContain("throw new Error(\"Agent task review inbox read was not confirmed by D1.\")");
  expect(taskReviewInbox).toContain("items: result.results.map");
});

test("agent control-plane mutations confirm every D1 write and matching audit result", () => {
  expect(api).toContain("function confirmedBatchChanges(");
  const endpoints = [
    "createAgentDraft",
    "createCapabilityDraft",
    "changeAgentLifecycle",
    "changeCapabilityStatus",
    "issueAgentCapabilityGrant",
    "revokeAgentCapabilityGrant",
  ];
  for (const endpoint of endpoints) {
    const start = api.indexOf("export const " + endpoint);
    const next = api.indexOf("\nexport const ", start + 1);
    const handler = api.slice(start, next < 0 ? api.length : next);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(handler).toContain("confirmedBatchChanges(");
  }
});

test("mission creation rejects truncated D1 write batches", () => {
  expect(missionDraft).toContain("!Array.isArray(batch) || batch.length !== statements.length");
  expect(missionDraft).toContain("batch.some(result => result.success !== true)");
  expect(missionDraft).toContain("batch.some(result => (result.meta?.changes ?? 0) !== 1)");
});

test("mission cancellation decisions reject incomplete D1 evidence read batches", () => {
  expect(cancellationDecision).toContain("reads.length !== 11");
  expect(cancellationDecision).toContain("reads.some(r=>r.success!==true || !Array.isArray(r.results))");
  expect(cancellationDecision).toContain("result.success !== true || (result.meta?.changes??0)!==1");
});
