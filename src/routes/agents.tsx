import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { changeAgentLifecycle, changeCapabilityStatus, createAgentDraft, createCapabilityDraft, getAgentControlPlaneOverview, revokeAgentCapabilityGrant } from "@/lib/api/agent-control-plane.functions";

export const Route = createFileRoute("/agents")({ component: AgentControlPlanePage });

type Overview = Awaited<ReturnType<typeof getAgentControlPlaneOverview>>;

function AgentControlPlanePage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let active = true;
    void getAgentControlPlaneOverview()
      .then((result) => {
        if (active) setOverview(result);
      })
      .catch(() => {
        if (active) setError("تعذر التحقق من صلاحية المالك أو تحميل سجل الوكلاء.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function refreshOverview() {
    const result = await getAgentControlPlaneOverview();
    setOverview(result);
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
        <a className="sw-nav-cta" href="/developer">مركز المالك ↗</a>
      </header>

      <section className="sw-dashboard-state">
        <p className="sw-overline">PRIVATE AI CONTROL PLANE</p>
        <h1>سجل الوكلاء <em>والصلاحيات</em></h1>
        <p>عرض مباشر لتعريفات الوكلاء والقدرات وسجلات القرارات والموافقات والتدقيق. لا تظهر مفاتيح أو قيم أسرار أو بيانات اعتماد.</p>
        {loading && <p role="status">جارٍ تحميل السجل...</p>}
        {error && <p role="alert">{error}</p>}
      </section>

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
