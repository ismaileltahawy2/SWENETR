import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import {
  changeAgentLifecycle, changeCapabilityStatus, createAgentDraft, createCapabilityDraft,
  getAgentControlPlaneOverview, revokeAgentCapabilityGrant, grantAgentHumanReviewer,
  listAgentHumanReviewerGrants, revokeAgentHumanReviewerGrant, getAgentRuntimeHealth,
  revokeAgentWorkloadCredential, revokeAgentVerifierCredential, provisionAgentVerifierCredential,
  listAgentVerifierSecretQuarantine, retryAgentVerifierSecretQuarantineCleanup, inspectAgentEnvelopeRootKeyRetirementStatus, listConfiguredAgentEnvelopeRetiringRootKeyIds,
} from "@/lib/api/agent-control-plane.functions";

export const Route = createFileRoute("/agents")({ component: AgentControlPlanePage });

type Overview = Awaited<ReturnType<typeof getAgentControlPlaneOverview>>;
type ReviewerGrant = Awaited<ReturnType<typeof listAgentHumanReviewerGrants>>["grants"][number];
type RuntimeHealth = Awaited<ReturnType<typeof getAgentRuntimeHealth>>;
type VerifierQuarantine = Awaited<ReturnType<typeof listAgentVerifierSecretQuarantine>>["quarantinedSecrets"][number];

function AgentControlPlanePage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [reviewerGrants, setReviewerGrants] = useState<ReviewerGrant[]>([]);
  const [verifierQuarantine, setVerifierQuarantine] = useState<VerifierQuarantine[]>([]);
  const [runtimeHealth, setRuntimeHealth] = useState<RuntimeHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [oneTimeVerifierToken, setOneTimeVerifierToken] = useState<string | null>(null);
  const [verifierTokenExpiry, setVerifierTokenExpiry] = useState<number | null>(null);
  const [retiringKeyIdsInput, setRetiringKeyIdsInput] = useState("");
  const [retirementInspection, setRetirementInspection] = useState<Awaited<ReturnType<typeof inspectAgentEnvelopeRootKeyRetirementStatus>> | null>(null);
  const [retirementInspectionError, setRetirementInspectionError] = useState<string | null>(null);
  const [inspectingRetirement, setInspectingRetirement] = useState(false);
  const [loadingRetiringIds, setLoadingRetiringIds] = useState(false);
  const [retiringKeyConfigurationStatus, setRetiringKeyConfigurationStatus] = useState<"configured" | "missing" | "active-missing" | null>(null);

  useEffect(() => {
    if (!oneTimeVerifierToken || verifierTokenExpiry === null) return;
    const remainingMs = Math.max(0, verifierTokenExpiry * 1000 - Date.now());
    const timeoutId = window.setTimeout(() => {
      setOneTimeVerifierToken(null);
      setVerifierTokenExpiry(null);
      setActionMessage("انتهت صلاحية رمز الاعتماد وتم إخفاؤه من الصفحة.");
    }, remainingMs);
    return () => window.clearTimeout(timeoutId);
  }, [oneTimeVerifierToken, verifierTokenExpiry]);

  useEffect(() => {
    if (!oneTimeVerifierToken) return;
    const clearOneTimeToken = () => {
      setOneTimeVerifierToken(null);
      setVerifierTokenExpiry(null);
    };
    window.addEventListener("pagehide", clearOneTimeToken);
    return () => window.removeEventListener("pagehide", clearOneTimeToken);
  }, [oneTimeVerifierToken]);

  useEffect(() => {
    let active = true;
    void Promise.all([getAgentControlPlaneOverview(), listAgentHumanReviewerGrants(), getAgentRuntimeHealth(), listAgentVerifierSecretQuarantine()])
      .then(([result, grantResult, healthResult, quarantineResult]) => {
        if (active) {
          setOverview(result);
          setReviewerGrants(grantResult.grants);
          setRuntimeHealth(healthResult);
          setVerifierQuarantine(quarantineResult.quarantinedSecrets);
        }
      })
      .catch(() => {
        if (active) setError("تعذر التحقق من صلاحية المالك أو تحميل سجل الوكلاء والتفويضات.");
      })
      .finally(() => {
        if (active) { setLoading(false); setHealthLoading(false); }
      });
    return () => {
      active = false;
    };
  }, []);

  async function refreshOverview() {
    const [result, grantResult, healthResult, quarantineResult] = await Promise.all([
      getAgentControlPlaneOverview(),
      listAgentHumanReviewerGrants(),
      getAgentRuntimeHealth(),
      listAgentVerifierSecretQuarantine(),
    ]);
    setOverview(result);
    setReviewerGrants(grantResult.grants);
    setRuntimeHealth(healthResult);
    setVerifierQuarantine(quarantineResult.quarantinedSecrets);
  }

  async function loadConfiguredRetiringKeys() {
    setLoadingRetiringIds(true);
    setRetirementInspectionError(null);
    try {
      const result = await listConfiguredAgentEnvelopeRetiringRootKeyIds();
      setRetiringKeyIdsInput(result.retiringRootKeyIds.join("\n"));
      setRetirementInspection(null);
      setRetiringKeyConfigurationStatus(
        (!result.activeRootKeyIdConfigured || !result.activeRootKeyBindingConfigured) ? "active-missing" :
        !result.retiringKeyMapConfigured ? "missing" : "configured",
      );
      if (!result.activeRootKeyIdConfigured || !result.activeRootKeyBindingConfigured) {
        setRetirementInspectionError("معرّف المفتاح النشط أو ربط Secrets Store للمفتاح النشط غير مهيأ؛ لا يمكن اعتبار قائمة التقاعد مكتملة.");
      } else if (!result.retiringKeyMapConfigured) {
        setRetirementInspectionError("ربط مفاتيح التقاعد غير مهيأ؛ القائمة الفارغة لا تثبت عدم وجود مفاتيح قديمة.");
      } else if (result.retiringRootKeyIds.length === 0) {
        setRetirementInspectionError("خريطة مفاتيح التقاعد مهيأة لكنها لا تحتوي على مفاتيح قديمة.");
      }
    } catch {
      setRetirementInspectionError("تعذر قراءة قائمة معرّفات المفاتيح القديمة. لم يتم تحميل أي بيانات.");
    } finally {
      setLoadingRetiringIds(false);
    }
  }

  async function inspectRetiringKeys() {
    const retiringRootKeyIds = retiringKeyIdsInput.split(/[\s,;]+/).map((id) => id.trim()).filter(Boolean);
    setInspectingRetirement(true);
    setRetirementInspection(null);
    setRetirementInspectionError(null);
    try {
      const result = await inspectAgentEnvelopeRootKeyRetirementStatus({ data: { retiringRootKeyIds } });
      setRetirementInspection(result);
    } catch {
      setRetirementInspectionError("تعذر إكمال الفحص. اعتبر التقاعد محظوراً حتى ينجح فحص كامل للجدولين.");
    } finally {
      setInspectingRetirement(false);
    }
  }

  async function refreshRuntimeHealth() {
    setHealthLoading(true);
    try {
      setRuntimeHealth(await getAgentRuntimeHealth());
    } finally {
      setHealthLoading(false);
    }
  }

  async function createReviewerGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setCreating(true);
    setActionMessage(null);
    try {
      const notBefore = Math.floor(new Date(String(form.get("notBefore") ?? "")).getTime() / 1000);
      const expiresAt = Math.floor(new Date(String(form.get("expiresAt") ?? "")).getTime() / 1000);
      const result = await grantAgentHumanReviewer({
        data: {
          reviewerUserId: String(form.get("reviewerUserId") ?? ""),
          tenantId: String(form.get("tenantId") ?? ""),
          capabilityId: String(form.get("capabilityId") ?? ""),
          resourceId: String(form.get("resourceId") ?? ""),
          notBeforeEpochSeconds: notBefore,
          expiresAtEpochSeconds: expiresAt,
          idempotencyKey: crypto.randomUUID(),
        },
      });
      if (result.status === "created" || result.status === "already_created") {
        formElement.reset();
        await refreshOverview();
        setActionMessage("تم تسجيل تفويض المراجع المحدد النطاق: " + result.grantId);
      } else {
        setActionMessage("لم يُنشأ التفويض. تحقق من المستخدم والقدرة والنطاق والمدة.");
      }
    } catch {
      setActionMessage("تعذر إنشاء تفويض المراجع. لم يتم تأكيد أي تغيير.");
    } finally {
      setCreating(false);
    }
  }

  async function revokeReviewerGrant(grantId: string) {
    setBusyId(grantId);
    setActionMessage(null);
    try {
      const result = await revokeAgentHumanReviewerGrant({
        data: {
          grantId,
          reasonCode: "owner_revoked",
          idempotencyKey: crypto.randomUUID(),
        },
      });
      await refreshOverview();
      setActionMessage(result.status === "revoked" || result.status === "already_revoked"
        ? "تم إلغاء تفويض المراجع؛ وستُرفض التأثيرات المعتمدة التي لم يبدأ تنفيذها."
        : "لم يتم إلغاء التفويض. تحقق من حالته الحالية.");
    } catch {
      setActionMessage("تعذر إلغاء تفويض المراجع. لم يتم تأكيد أي تغيير.");
    } finally {
      setBusyId(null);
    }
  }

  async function revokeWorkloadCredential(workloadId: string) {
    if (!window.confirm("سيؤدي هذا الإجراء إلى إبطال اعتماد هوية التشغيل فوراً. هل تريد المتابعة؟")) return;
    setBusyId(workloadId);
    setActionMessage(null);
    try {
      const result = await revokeAgentWorkloadCredential({
        data: {
          workloadId,
          reasonCode: "owner_revoked",
          idempotencyKey: crypto.randomUUID(),
        },
      });
      await refreshOverview();
      setActionMessage(result.status === "revoked" || result.status === "already_inactive"
        ? "تم إلغاء اعتماد هوية التشغيل؛ وسيُرفض أي رمز تابع لها."
        : "لم يتم تغيير حالة هوية التشغيل.");
    } catch {
      setActionMessage("تعذر إلغاء اعتماد هوية التشغيل. تحقق من الاتصال وحالة السجل.");
    } finally {
      setBusyId(null);
    }
  }

  async function retryVerifierSecretCleanup(item: VerifierQuarantine) {
    const quarantineId = `${item.verifier_id}:${item.verifier_version}:${item.credential_version}`;
    if (!window.confirm("سيُعاد تنفيذ حذف السر المعزول. سيظل الاعتماد مبطلاً حتى لو فشلت إعادة المحاولة. هل تريد المتابعة؟")) return;
    setBusyId(quarantineId);
    setActionMessage(null);
    try {
      const result = await retryAgentVerifierSecretQuarantineCleanup({
        data: {
          verifierId: item.verifier_id,
          verifierVersion: item.verifier_version,
          credentialVersion: Number(item.credential_version),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      await refreshOverview();
      setActionMessage(result.status === "recovered" || result.status === "already_recovered"
        ? "تم تأكيد حذف السر وإغلاق سجل العزل."
        : "لم يعد سجل العزل موجوداً.");
    } catch {
      setActionMessage("تعذر تأكيد حذف السر. سيظل سجل العزل مفتوحاً لإعادة المحاولة.");
    } finally {
      setBusyId(null);
    }
  }

  async function issueVerifierCredential(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (!window.confirm("سيُصدر هذا الإجراء رمز اعتماد قصير العمر مرتبطاً بمحاولة وتأثير ومنحة محددة. سيظهر الرمز مرة واحدة فقط. هل تريد المتابعة؟")) return;
    setCreating(true);
    setActionMessage(null);
    setOneTimeVerifierToken(null);
    setVerifierTokenExpiry(null);
    try {
      const result = await provisionAgentVerifierCredential({
        data: {
          verifierId: String(form.get("verifierId") ?? ""),
          verifierVersion: String(form.get("verifierVersion") ?? ""),
          verifierGrantId: String(form.get("verifierGrantId") ?? ""),
          attemptId: String(form.get("attemptId") ?? ""),
          effectId: String(form.get("effectId") ?? ""),
          lifetimeSeconds: Number(form.get("lifetimeSeconds") ?? 120),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      formElement.reset();
      setOneTimeVerifierToken(result.bearerToken);
      setVerifierTokenExpiry(result.bearerExpiresAtEpochSeconds);
      await refreshOverview();
      setActionMessage("تم إصدار الاعتماد. انسخ الرمز الآن؛ لن يُعرض مرة أخرى بعد إغلاق هذه الرسالة.");
    } catch {
      setActionMessage("تعذر إصدار الاعتماد. يجب أن تكون المنحة والمحاولة والتأثير نشطة ومتطابقة، وأن يكون المُحقِّق مستقلاً عن الوكيل المنفذ.");
    } finally {
      setCreating(false);
    }
  }

  async function revokeVerifierCredential(verifierId: string, verifierVersion: string, credentialVersion: number) {
    if (!window.confirm("سيؤدي هذا الإجراء إلى إبطال اعتماد المُحقِّق فوراً ومنع استخدام رمزه. هل تريد المتابعة؟")) return;
    const actionId = verifierId + "@" + verifierVersion + "/v" + credentialVersion;
    setBusyId(actionId);
    setActionMessage(null);
    try {
      const result = await revokeAgentVerifierCredential({
        data: {
          verifierId, verifierVersion, credentialVersion,
          reasonCode: "owner_revoked",
          idempotencyKey: crypto.randomUUID(),
        },
      });
      await refreshOverview();
      setActionMessage(result.status === "revoked" || result.status === "already_inactive"
        ? "تم إبطال اعتماد المُحقِّق؛ وستُرفض محاولات التحقق اللاحقة."
        : "لم تتغير حالة اعتماد المُحقِّق.");
    } catch {
      setActionMessage("تعذر إبطال اعتماد المُحقِّق. قد يكون السجل مبطلاً بالفعل ويحتاج حذف السر إلى إعادة المحاولة.");
    } finally {
      setBusyId(null);
    }
  }

  async function createAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setCreating(true);
    setActionMessage(null);
    try {
      const result = await createAgentDraft({
        data: {
          agentKey: String(form.get("agentKey") ?? ""),
          displayName: String(form.get("displayName") ?? ""),
          domainKey: String(form.get("domainKey") ?? ""),
          purpose: String(form.get("purpose") ?? ""),
          agentVersion: String(form.get("agentVersion") ?? "1.0.0"),
          inputSchemaVersion: String(form.get("inputSchemaVersion") ?? "v1"),
          outputSchemaVersion: String(form.get("outputSchemaVersion") ?? "v1"),
          riskCeiling: Number(form.get("riskCeiling") ?? 0),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      formElement.reset();
      await refreshOverview();
      setActionMessage("تم إنشاء تعريف الوكيل كمسودة غير مفعّلة: " + result.agentId);
    } catch {
      setActionMessage("تعذر إنشاء مسودة الوكيل. تحقق من عدم تكرار المفتاح والإصدار.");
    } finally {
      setCreating(false);
    }
  }

  async function createCapability(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setCreating(true);
    setActionMessage(null);
    try {
      const result = await createCapabilityDraft({
        data: {
          capabilityKey: String(form.get("capabilityKey") ?? ""),
          resourceType: String(form.get("resourceType") ?? ""),
          operation: String(form.get("operation") ?? ""),
          dataClassification: String(form.get("dataClassification") ?? "internal") as "public" | "internal" | "confidential" | "restricted",
          riskTier: Number(form.get("riskTier") ?? 0),
          approvalClass: String(form.get("approvalClass") ?? "owner") as "none" | "human" | "owner",
          policyVersion: String(form.get("policyVersion") ?? "policy-v1"),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      formElement.reset();
      await refreshOverview();
      setActionMessage("تم إنشاء تعريف القدرة كمسودة غير مفعّلة: " + result.capabilityId);
    } catch {
      setActionMessage("تعذر إنشاء مسودة القدرة. تحقق من عدم تكرار المفتاح وإصدار السياسة.");
    } finally {
      setCreating(false);
    }
  }


  async function revokeGrant(grantId: string) {
    setBusyId(grantId);
    setActionMessage(null);
    try {
      const result = await revokeAgentCapabilityGrant({
        data: { grantId, idempotencyKey: crypto.randomUUID() },
      });
      await refreshOverview();
      setActionMessage(result.changed ? "تم إلغاء التفويض وتسجيل الحدث." : "التفويض غير نشط بالفعل.");
    } catch {
      setActionMessage("تعذر إلغاء التفويض. لم يتم تأكيد أي تغيير.");
    } finally {
      setBusyId(null);
    }
  }

  async function updateAgent(agentId: string, lifecycleState: "active" | "suspended" | "retired") {
    setBusyId(agentId);
    setActionMessage(null);
    try {
      const result = await changeAgentLifecycle({
        data: { agentId, lifecycleState, idempotencyKey: crypto.randomUUID() },
      });
      await refreshOverview();
      setActionMessage(result.changed ? "تم تسجيل تغيير حالة الوكيل وتدقيقه." : "لم يحدث تغيير؛ راجع حالة الوكيل الحالية.");
    } catch {
      setActionMessage("تعذر تغيير حالة الوكيل. لم يتم تأكيد أي تغيير.");
    } finally {
      setBusyId(null);
    }
  }

  async function updateCapability(capabilityId: string, status: "active" | "deprecated") {
    setBusyId(capabilityId);
    setActionMessage(null);
    try {
      const result = await changeCapabilityStatus({
        data: { capabilityId, status, idempotencyKey: crypto.randomUUID() },
      });
      await refreshOverview();
      setActionMessage(result.changed ? "تم تسجيل تغيير حالة القدرة وتدقيقه." : "لم يحدث تغيير؛ راجع حالة القدرة الحالية.");
    } catch {
      setActionMessage("تعذر تغيير حالة القدرة. لم يتم تأكيد أي تغيير.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="sw-page sw-dashboard-page" dir="rtl">
      <header className="sw-nav">
        <a className="sw-brand" href="/">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <a className="sw-nav-cta" href="/agent-approvals">مراجعة التأثيرات ↗</a>
      </header>

      <section className="sw-dashboard-state">
        <p className="sw-overline">PRIVATE AI CONTROL PLANE</p>
        <h1>سجل الوكلاء <em>والصلاحيات</em></h1>
        <p>عرض مباشر لتعريفات الوكلاء والقدرات وسجلات القرارات والموافقات والتدقيق. لا تظهر مفاتيح أو قيم أسرار أو بيانات اعتماد.</p>
        {loading && <p role="status">جارٍ تحميل السجل...</p>}
        {error && <p role="alert">{error}</p>}
      </section>

      <section className="sw-dashboard-state">
        <div className="sw-section-heading">
          <div>
            <p className="sw-overline">RUNTIME HEALTH</p>
            <h2>صحة تشغيل الوكلاء</h2>
          </div>
          <button className="sw-button" type="button" disabled={healthLoading} onClick={() => {
            void refreshRuntimeHealth().catch(() => setError("تعذر تحديث مؤشرات صحة تشغيل الوكلاء."));
          }}>{healthLoading ? "جارٍ التحديث..." : "تحديث المؤشرات"}</button>
        </div>
        {healthLoading && !runtimeHealth && <p role="status">جارٍ قراءة مؤشرات التشغيل...</p>}
        {runtimeHealth?.status === "ok" && (
          <>
            <p><strong>الحالة العامة:</strong> {
              runtimeHealth.snapshot.status === "healthy" ? "مستقر حسب المؤشرات المتاحة" :
              runtimeHealth.snapshot.status === "degraded" ? "توجد مؤشرات تحتاج متابعة" :
              "توجد حالات تتطلب مراجعة بشرية"
            }</p>
            <p>آخر قراءة: {new Intl.DateTimeFormat("ar-EG", {dateStyle:"medium",timeStyle:"short"}).format(new Date(runtimeHealth.snapshot.observedAtEpochSeconds*1000))}</p>
            <dl className="sw-owner-module-grid">
              <div className="sw-owner-module"><dt>الوكلاء النشطون</dt><dd>{runtimeHealth.snapshot.activeAgents}</dd></div>
              <div className="sw-owner-module"><dt>هويات التشغيل الصالحة</dt><dd>{runtimeHealth.snapshot.activeWorkloads}</dd></div>
              <div className="sw-owner-module"><dt>المهام المنتظرة</dt><dd>{runtimeHealth.snapshot.queuedTasks}</dd></div>
              <div className="sw-owner-module"><dt>المهام النشطة</dt><dd>{runtimeHealth.snapshot.activeTasks}</dd></div>
              <div className="sw-owner-module"><dt>نبضات تشغيل متأخرة</dt><dd>{runtimeHealth.snapshot.staleRunningLeases}</dd></div>
              <div className="sw-owner-module"><dt>توزيعات منتهية</dt><dd>{runtimeHealth.snapshot.expiredDispatches}</dd></div>
              <div className="sw-owner-module"><dt>جلسات منتهية</dt><dd>{runtimeHealth.snapshot.expiredLeases}</dd></div>
              <div className="sw-owner-module"><dt>مهام تنتظر مراجعة بشرية</dt><dd>{runtimeHealth.snapshot.tasksNeedingHumanReview}</dd></div>
              <div className="sw-owner-module"><dt>موافقات معلقة</dt><dd>{runtimeHealth.snapshot.approvalPendingEffects}</dd></div>
              <div className="sw-owner-module"><dt>نتائج تأثيرات غير محسومة</dt><dd>{runtimeHealth.snapshot.unknownEffectOutcomes}</dd></div>
              <div className="sw-owner-module"><dt>مهام رئيسية فاشلة</dt><dd>{runtimeHealth.snapshot.failedMissions}</dd></div>
              <div className="sw-owner-module"><dt>وكلاء بتكرار الفشل خلال ساعة</dt><dd>{runtimeHealth.snapshot.repeatedFailureAgents}</dd></div>
              <div className="sw-owner-module"><dt>عمر أقدم مراجعة بشرية (دقيقة)</dt><dd>{Math.floor(runtimeHealth.snapshot.oldestHumanReviewAgeSeconds / 60)}</dd></div>
              <div className="sw-owner-module"><dt>عمر أقدم موافقة معلقة (دقيقة)</dt><dd>{Math.floor(runtimeHealth.snapshot.oldestPendingApprovalAgeSeconds / 60)}</dd></div>
            </dl>
            <p>هذه مؤشرات قاعدة البيانات وسجل التشغيل؛ ولا تمثل فحصاً حياً لمزودي الخدمات أو اتصالاً خارجياً.</p>
          </>
        )}
        {runtimeHealth?.status === "not_authorized" && <p role="alert">لا تتوفر صلاحية قراءة مؤشرات التشغيل.</p>}
        {runtimeHealth?.status === "invalid_request" && <p role="alert">تعذر تكوين قراءة مؤشرات التشغيل.</p>}
      </section>

      {overview && (
        <section className="sw-dashboard-state">
          <h2>هويات تشغيل الوكلاء</h2>
          <p>هذه بيانات وصفية فقط. لا تُعرض الرموز أو مراجع الأسرار أو مفاتيح التشفير هنا.</p>
          {overview.workloads.length === 0 ? (
            <p>لا توجد هويات تشغيل مسجلة.</p>
          ) : (
            <div className="sw-table-wrap">
              <table className="sw-data-table">
                <thead><tr><th>الوكيل</th><th>معرف التشغيل</th><th>إصدار الاعتماد</th><th>الحالة</th><th>انتهاء الصلاحية</th><th>الإجراء</th></tr></thead>
                <tbody>
                  {overview.workloads.map((workload) => (
                    <tr key={String(workload.workload_id)}>
                      <td>{String(workload.display_name)} ({String(workload.agent_key)})</td>
                      <td>{String(workload.workload_id)}</td>
                      <td>{String(workload.credential_version)}</td>
                      <td>{String(workload.status)}</td>
                      <td>{new Date(Number(workload.expires_at_epoch_seconds) * 1000).toLocaleString("ar-EG")}</td>
                      <td>
                        {workload.status !== "revoked" && (
                          <button type="button" disabled={busyId === String(workload.workload_id)}
                            onClick={() => void revokeWorkloadCredential(String(workload.workload_id))}>
                            {busyId === String(workload.workload_id) ? "جارٍ الإلغاء..." : "إلغاء الاعتماد"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {overview && (
        <section className="sw-dashboard-state">
          <h2>اعتمادات المُحقِّقين المستقلين</h2>
          <p>تعرض هذه القائمة بيانات الاعتماد الوصفية فقط؛ ولا تعرض الرموز أو مفاتيح التشفير.</p>
          {overview.verifierCredentials.length === 0 ? (
            <p>لا توجد اعتمادات مُحقِّقين مسجلة.</p>
          ) : (
            <div className="sw-table-wrap">
              <table className="sw-data-table">
                <thead><tr><th>المُحقِّق</th><th>الإصدار</th><th>إصدار الاعتماد</th><th>مصدر التحقق</th><th>الحالة</th><th>الانتهاء</th><th>الإجراء</th></tr></thead>
                <tbody>
                  {overview.verifierCredentials.map((credential) => {
                    const actionId = String(credential.verifier_id) + "@" + String(credential.verifier_version) + "/v" + String(credential.credential_version);
                    return (
                      <tr key={actionId}>
                        <td>{String(credential.verifier_id)}</td>
                        <td>{String(credential.verifier_version)}</td>
                        <td>{String(credential.credential_version)}</td>
                        <td>{String(credential.source_system)}</td>
                        <td>{String(credential.status)}</td>
                        <td>{new Date(Number(credential.expires_at_epoch_seconds) * 1000).toLocaleString("ar-EG")}</td>
                        <td>
                          {credential.status !== "revoked" && (
                            <button type="button" disabled={busyId === actionId}
                              onClick={() => void revokeVerifierCredential(
                                String(credential.verifier_id), String(credential.verifier_version), Number(credential.credential_version),
                              )}>
                              {busyId === actionId ? "جارٍ الإبطال..." : "إبطال الاعتماد"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {verifierQuarantine.length > 0 && (
        <section className="sw-dashboard-state">
          <h2>أسرار المُحقِّقين المعزولة — تتطلب معالجة</h2>
          <p>هذه المراجع لا تعني أن الاعتماد ما زال صالحاً؛ فالإبطال في قاعدة البيانات يظل نافذاً. أعد محاولة الحذف حتى يُؤكد المخزن نجاحه.</p>
          <div className="sw-table-wrap">
            <table className="sw-data-table">
              <thead><tr><th>المُحقِّق</th><th>إصدار الاعتماد</th><th>سبب العزل</th><th>محاولات الحذف</th><th>آخر محاولة</th><th>الإجراء</th></tr></thead>
              <tbody>
                {verifierQuarantine.map((item) => {
                  const quarantineId = `${item.verifier_id}:${item.verifier_version}:${item.credential_version}`;
                  return (
                    <tr key={quarantineId}>
                      <td>{String(item.verifier_id)} / {String(item.verifier_version)}</td>
                      <td>{String(item.credential_version)}</td>
                      <td>{String(item.reason_code)}</td>
                      <td>{String(item.cleanup_attempts)}</td>
                      <td>{new Date(Number(item.last_failure_epoch_seconds) * 1000).toLocaleString("ar-EG")}</td>
                      <td><button type="button" disabled={busyId === quarantineId}
                        onClick={() => void retryVerifierSecretCleanup(item)}>
                        {busyId === quarantineId ? "جارٍ التحقق..." : "إعادة محاولة الحذف"}
                      </button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {overview && (
        <section className="sw-dashboard-state">
          <h2>إصدار اعتماد مُحقِّق — صلاحية المالك</h2>
          <p>الإصدار محصور في محاولة تنفيذ وتأثير ومنحة نشطة محددة. الرمز قصير العمر (30–180 ثانية)، ولا يُخزَّن نصه الصريح في قاعدة البيانات أو سجل التدقيق.</p>
          <form className="sw-form" onSubmit={issueVerifierCredential}>
            <label>معرّف المُحقِّق<input name="verifierId" required minLength={3} maxLength={160} /></label>
            <label>إصدار المُحقِّق<input name="verifierVersion" required maxLength={80} /></label>
            <label>معرّف المنحة<input name="verifierGrantId" required minLength={3} maxLength={160} /></label>
            <label>معرّف محاولة التنفيذ<input name="attemptId" required minLength={3} maxLength={160} /></label>
            <label>معرّف التأثير<input name="effectId" required minLength={3} maxLength={160} /></label>
            <label>عمر الرمز بالثواني<select name="lifetimeSeconds" defaultValue="120"><option value="30">30</option><option value="60">60</option><option value="120">120</option><option value="180">180</option></select></label>
            <button className="sw-button sw-button-gold" type="submit" disabled={creating}>إصدار الرمز لمرة واحدة</button>
          </form>
          {oneTimeVerifierToken && (
            <div className="sw-dashboard-state" role="alert">
              <h3>رمز الاعتماد — لن يُعرض مجدداً</h3>
              <p>ينتهي في: {verifierTokenExpiry ? new Date(verifierTokenExpiry * 1000).toLocaleString("ar-EG") : "—"}</p>
              <textarea readOnly rows={4} value={oneTimeVerifierToken} aria-label="رمز اعتماد المُحقِّق لمرة واحدة" />
              <button type="button" onClick={() => {
                void navigator.clipboard.writeText(oneTimeVerifierToken).then(() => {
                  setOneTimeVerifierToken(null);
                  setVerifierTokenExpiry(null);
                  setActionMessage("تم نسخ الرمز ثم إخفاؤه من الصفحة.");
                }).catch(() => setActionMessage("تعذر النسخ التلقائي. انسخ الرمز يدوياً ثم أغلق العرض."));
              }}>نسخ الرمز وإخفاؤه</button>
              <button type="button" onClick={() => {
                setOneTimeVerifierToken(null);
                setVerifierTokenExpiry(null);
              }}>إخفاء الرمز الآن</button>
            </div>
          )}
        </section>
      )}

      {overview && (
        <section className="sw-dashboard-state">
          <h2>فحص مفاتيح التشفير قبل التقاعد — قراءة فقط</h2>
          <p>أدخل معرّفات المفاتيح القديمة (كل معرّف في سطر أو مفصول بفاصلة). يفحص النظام مراجعها في جدولي أسرار التشغيل والمُحقِّق. لا ينفذ هذا الفحص إعادة تغليف أو حذفاً أو تعطيل مفاتيح.</p>
          <div className="sw-form">
            <button type="button" onClick={() => void loadConfiguredRetiringKeys()} disabled={loadingRetiringIds}>
              {loadingRetiringIds ? "جارٍ تحميل المعرّفات..." : "تحميل معرّفات المفاتيح القديمة المهيأة"}
            </button>
          </div>
          <form className="sw-form" onSubmit={(event) => { event.preventDefault(); void inspectRetiringKeys(); }}>
            <label>معرّفات مفاتيح التقاعد<textarea rows={3} value={retiringKeyIdsInput} onChange={(event) => setRetiringKeyIdsInput(event.target.value)} placeholder="root-key-2026-01" required /></label>
            <button type="submit" disabled={inspectingRetirement || !retiringKeyIdsInput.trim()}>
              {inspectingRetirement ? "جارٍ فحص مراجع المفاتيح..." : "فحص المراجع في الجدولين"}
            </button>
          </form>
          {retiringKeyConfigurationStatus && <p>حالة الإعداد: {retiringKeyConfigurationStatus === "configured" ? "روابط المعرّفات مهيأة" : retiringKeyConfigurationStatus === "missing" ? "خريطة المفاتيح القديمة غير مهيأة" : "إعداد المفتاح النشط غير مكتمل"}</p>}
          {retirementInspectionError && <p role="alert">{retirementInspectionError}</p>}
          {retirementInspection && (
            <>
              <p>وقت الفحص: {new Date(retirementInspection.inspectedAtEpochSeconds * 1000).toLocaleString("ar-EG")}</p>
              <p>{retirementInspection.allEligibleForRetirement
                ? "لا توجد مراجع في الجدولين للمفاتيح المحددة. هذا شرط ضروري فقط، وليس إذناً بالتقاعد."
                : "توجد مراجع متبقية؛ التقاعد محظور لهذه المفاتيح."}</p>
              <div className="sw-table-wrap">
                <table className="sw-data-table">
                  <thead><tr><th>معرّف المفتاح</th><th>أسرار التشغيل</th><th>أسرار المُحقِّق</th><th>نتيجة الفحص</th></tr></thead>
                  <tbody>{retirementInspection.results.map((item) => (
                    <tr key={item.rootKeyId}>
                      <td>{item.rootKeyId}</td><td>{item.workloadEnvelopeCount}</td><td>{item.verifierEnvelopeCount}</td>
                      <td>{item.eligibleForRetirement ? "صفر مراجع" : "مراجع متبقية — محظور"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <p>هذا فحص رصدي لحظي وليس قفلاً ذرياً على عمليات الكتابة؛ قد تتغير المراجع بعد ظهوره. لا يغني عن اختبار القراءة بالمفتاح النشط والتحقق المستقل من بيئة قاعدة البيانات. لا يوجد إجراء تقاعد أو حذف في هذه الشاشة.</p>
            </>
          )}
        </section>
      )}

      {actionMessage && <section className="sw-dashboard-state" role="status"><p>{actionMessage}</p></section>}

      {overview && (
        <>
          <section className="sw-dashboard-state">
            <h2>تسجيل وكيل جديد — مسودة فقط</h2>
            <form className="sw-form" onSubmit={createAgent}>
              <label>مفتاح الوكيل<input name="agentKey" required minLength={3} maxLength={80} pattern="[a-z][a-z0-9._-]*" placeholder="catalog.researcher" /></label>
              <label>الاسم الظاهر<input name="displayName" required minLength={2} maxLength={120} /></label>
              <label>النطاق<input name="domainKey" required minLength={2} maxLength={80} pattern="[a-z][a-z0-9._-]*" placeholder="catalog" /></label>
              <label>الغرض<input name="purpose" required minLength={10} maxLength={1000} /></label>
              <label>الإصدار<input name="agentVersion" defaultValue="1.0.0" required /></label>
              <label>إصدار مخطط الإدخال<input name="inputSchemaVersion" defaultValue="v1" required /></label>
              <label>إصدار مخطط الإخراج<input name="outputSchemaVersion" defaultValue="v1" required /></label>
              <label>حد المخاطر (0–5)<input name="riskCeiling" type="number" min="0" max="5" defaultValue="0" required /></label>
              <button className="sw-button sw-button-gold" type="submit" disabled={creating}>إنشاء مسودة وكيل</button>
            </form>
          </section>

          <section className="sw-dashboard-state">
            <h2>تسجيل قدرة جديدة — مسودة فقط</h2>
            <form className="sw-form" onSubmit={createCapability}>
              <label>مفتاح القدرة<input name="capabilityKey" required minLength={3} maxLength={120} pattern="[a-z][a-z0-9._-]*" placeholder="catalog.product.read" /></label>
              <label>نوع المورد<input name="resourceType" required maxLength={80} placeholder="product" /></label>
              <label>العملية<input name="operation" required maxLength={80} placeholder="read" /></label>
              <label>تصنيف البيانات<select name="dataClassification" defaultValue="internal"><option value="public">عام</option><option value="internal">داخلي</option><option value="confidential">سري</option><option value="restricted">مقيّد</option></select></label>
              <label>درجة المخاطر<input name="riskTier" type="number" min="0" max="5" defaultValue="0" required /></label>
              <label>الموافقة المطلوبة<select name="approvalClass" defaultValue="owner"><option value="none">لا شيء</option><option value="human">موافقة بشرية</option><option value="owner">موافقة المالك</option></select></label>
              <label>إصدار السياسة<input name="policyVersion" defaultValue="policy-v1" required maxLength={80} /></label>
              <button className="sw-button sw-button-gold" type="submit" disabled={creating}>إنشاء مسودة قدرة</button>
            </form>
          </section>

          <section className="sw-dashboard-state">
            <h2>تعريفات الوكلاء</h2>
            {overview.agents.length === 0 ? (
              <p>لا توجد تعريفات مسجلة بعد.</p>
            ) : (
              <div className="sw-table-wrap">
                <table className="sw-data-table">
                  <thead><tr><th>المعرف</th><th>الوكيل</th><th>النطاق</th><th>الإصدار</th><th>الحالة</th><th>حد المخاطر</th><th>الإجراء</th></tr></thead>
                  <tbody>
                    {overview.agents.map((agent) => (
                      <tr key={String(agent.agent_id)}>
                        <td>{String(agent.agent_key)}</td>
                        <td>{String(agent.display_name)}</td>
                        <td>{String(agent.domain_key)}</td>
                        <td>{String(agent.agent_version)}</td>
                        <td>{String(agent.lifecycle_state)}</td>
                        <td>{String(agent.risk_ceiling)}</td>
                        <td>
                          {agent.lifecycle_state === "draft" && <button type="button" disabled={busyId === String(agent.agent_id)} onClick={() => void updateAgent(String(agent.agent_id), "active")}>تفعيل</button>}
                          {agent.lifecycle_state === "active" && <><button type="button" disabled={busyId === String(agent.agent_id)} onClick={() => void updateAgent(String(agent.agent_id), "suspended")}>تعليق</button> <button type="button" disabled={busyId === String(agent.agent_id)} onClick={() => void updateAgent(String(agent.agent_id), "retired")}>إيقاف نهائي</button></>}
                          {agent.lifecycle_state === "suspended" && <><button type="button" disabled={busyId === String(agent.agent_id)} onClick={() => void updateAgent(String(agent.agent_id), "active")}>إعادة تفعيل</button> <button type="button" disabled={busyId === String(agent.agent_id)} onClick={() => void updateAgent(String(agent.agent_id), "retired")}>إيقاف نهائي</button></>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="sw-dashboard-state">
            <h2>تعريفات القدرات</h2>
            {overview.capabilities.length === 0 ? (
              <p>لا توجد قدرات مسجلة بعد.</p>
            ) : (
              <div className="sw-table-wrap">
                <table className="sw-data-table">
                  <thead><tr><th>القدرة</th><th>المورد / العملية</th><th>التصنيف</th><th>المخاطر</th><th>الموافقة</th><th>الإصدار</th><th>الحالة</th><th>الإجراء</th></tr></thead>
                  <tbody>
                    {overview.capabilities.map((capability) => (
                      <tr key={String(capability.capability_id)}>
                        <td>{String(capability.capability_key)}</td>
                        <td>{String(capability.resource_type)} / {String(capability.operation)}</td>
                        <td>{String(capability.data_classification)}</td>
                        <td>{String(capability.risk_tier)}</td>
                        <td>{String(capability.approval_class)}</td>
                        <td>{String(capability.policy_version)}</td>
                        <td>{String(capability.status)}</td>
                        <td>
                          {capability.status === "draft" && <button type="button" disabled={busyId === String(capability.capability_id)} onClick={() => void updateCapability(String(capability.capability_id), "active")}>تفعيل</button>}
                          {capability.status !== "deprecated" && <button type="button" disabled={busyId === String(capability.capability_id)} onClick={() => void updateCapability(String(capability.capability_id), "deprecated")}>إيقاف القدرة</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="sw-dashboard-state">
            <h2>تفويضات قدرات الوكلاء</h2>
            <p>سجل آخر 100 تفويض للقدرات. لا تعرض هذه القائمة أي رموز أو مراجع أسرار؛ ويمكن إلغاء التفويض النشط مع تسجيل حدث التدقيق.</p>
            {overview.recentGrants.length === 0 ? (
              <p>لا توجد تفويضات قدرات مسجلة.</p>
            ) : (
              <div className="sw-table-wrap">
                <table className="sw-data-table">
                  <thead><tr><th>الوكيل</th><th>القدرة</th><th>النطاق</th><th>العملية</th><th>السياسة</th><th>الحالة</th><th>الانتهاء</th><th>الإجراء</th></tr></thead>
                  <tbody>
                    {overview.recentGrants.map((grant) => (
                      <tr key={String(grant.grant_id)}>
                        <td>{String(grant.agent_key)}</td>
                        <td>{String(grant.capability_key)}</td>
                        <td>{String(grant.tenant_id)} — {String(grant.resource_type)}:{String(grant.resource_id)}</td>
                        <td>{String(grant.operation)}</td>
                        <td>{String(grant.policy_version)}</td>
                        <td>{String(grant.status)}</td>
                        <td>{new Date(Number(grant.expires_at_epoch_seconds) * 1000).toLocaleString("ar-EG")}</td>
                        <td>
                          {grant.status === "active" && (
                            <button type="button" disabled={busyId === String(grant.grant_id)}
                              onClick={() => void revokeGrant(String(grant.grant_id))}>إلغاء التفويض</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="sw-dashboard-state">
            <h2>تفويض مراجعين بشريين — نطاق محدد</h2>
            <p>يمنح هذا التفويض حق مراجعة تأثيرات قدرة واحدة داخل مستأجر ومورد وعملية محددين. الحد الأقصى للمدة 90 يوماً، ولا يتيح الوصول إلى موارد أخرى.</p>
            <form className="sw-form" onSubmit={createReviewerGrant}>
              <label>معرف حساب المراجع<input name="reviewerUserId" required minLength={1} maxLength={160} /></label>
              <label>معرف المستأجر<input name="tenantId" required minLength={1} maxLength={160} /></label>
              <label>القدرة البشرية
                <select name="capabilityId" required defaultValue="">
                  <option value="" disabled>اختر قدرة نشطة</option>
                  {overview.capabilities.filter((capability) =>
                    capability.approval_class === "human" && capability.status === "active"
                  ).map((capability) => (
                    <option key={String(capability.capability_id)} value={String(capability.capability_id)}>
                      {String(capability.capability_key)} — {String(capability.resource_type)} / {String(capability.operation)}
                    </option>
                  ))}
                </select>
              </label>
              <label>معرف المورد المحدد<input name="resourceId" required minLength={1} maxLength={240} /></label>
              <label>بداية التفويض<input name="notBefore" type="datetime-local" required /></label>
              <label>انتهاء التفويض<input name="expiresAt" type="datetime-local" required /></label>
              <button type="submit" disabled={creating || overview.capabilities.every((capability) =>
                capability.approval_class !== "human" || capability.status !== "active"
              )}>إصدار التفويض</button>
            </form>
            <h3>سجل التفويضات (آخر 100)</h3>
            {reviewerGrants.length === 0 ? (
              <p>لا توجد تفويضات مراجعة مسجلة.</p>
            ) : (
              <div className="sw-table-wrap">
                <table className="sw-data-table">
                  <thead><tr><th>المراجع</th><th>المستأجر</th><th>القدرة / المورد</th><th>العملية</th><th>الحالة</th><th>الانتهاء</th><th>الإجراء</th></tr></thead>
                  <tbody>
                    {reviewerGrants.map((grant) => (
                      <tr key={grant.grant_id}>
                        <td>{grant.reviewer_user_id}</td>
                        <td>{grant.tenant_id}</td>
                        <td>{grant.capability_id} / {grant.resource_type}:{grant.resource_id}</td>
                        <td>{grant.operation}</td>
                        <td>{grant.status}</td>
                        <td>{new Date(grant.expires_at_epoch_seconds * 1000).toLocaleString("ar-EG")}</td>
                        <td>
                          {grant.status === "active" && (
                            <button type="button" disabled={busyId === grant.grant_id}
                              onClick={() => void revokeReviewerGrant(grant.grant_id)}>إلغاء التفويض</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="sw-dashboard-state">
            <h2>ملخص الرقابة</h2>
            <div className="sw-owner-module-grid">
              <article className="sw-owner-module"><h3>التفويضات</h3><pre>{JSON.stringify(overview.grantCounts, null, 2)}</pre></article>
              <article className="sw-owner-module"><h3>قرارات السياسات</h3><pre>{JSON.stringify(overview.decisionCounts, null, 2)}</pre></article>
              <article className="sw-owner-module"><h3>الموافقات</h3><pre>{JSON.stringify(overview.approvalCounts, null, 2)}</pre></article>
            </div>
          </section>

          <section className="sw-dashboard-state">
            <h2>آخر أحداث التدقيق</h2>
            {overview.recentAudit.length === 0 ? (
              <p>لا توجد أحداث تدقيق مسجلة بعد.</p>
            ) : (
              <ul>
                {overview.recentAudit.map((event, index) => (
                  <li key={index}>
                    {String(event.event_type)} — {String(event.entity_type)} — {String(event.created_at_epoch_seconds)}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
