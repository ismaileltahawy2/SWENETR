import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getAiAgentControlPlane } from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/admin/ai-agents")({
  component: AdminAiAgentControlPlanePage,
});

type ControlPlaneResult = Awaited<ReturnType<typeof getAiAgentControlPlane>>;
type ControlPlane = Extract<ControlPlaneResult, { ok: true }>;

const ROLE_LABELS: Record<string, string> = {
  customer: "عميل",
  merchant: "تاجر",
  supplier: "مورد",
};
const TRUST_LABELS: Record<string, string> = {
  platform_read_only: "قراءة عامة",
  tenant_read_only: "قراءة ضمن الحساب",
  proposal_only: "مقترحات فقط",
};
const MODE_LABELS: Record<string, string> = {
  read: "قراءة",
  prepare: "تحضير",
  execute: "تنفيذ",
};
const READINESS_ISSUE_LABELS: Record<string, string> = {
  agent_not_active: "الوكيل غير نشط",
  no_capabilities_assigned: "لا توجد صلاحيات مربوطة بالوكيل",
  capability_missing: "صلاحية غير موجودة",
  capability_not_read_only: "الصلاحية ليست للقراءة فقط",
  capability_execution_enabled: "تأثيرات جانبية أو تنفيذ مفعّل",
  role_policy_mismatch: "تعارض بين أدوار الوكيل والصلاحية",
  capability_assignment_ambiguous: "الصلاحية مرتبطة بأكثر من وكيل",
  agent_identity_ambiguous: "معرّف الوكيل مكرر في السجل",
  capability_identity_ambiguous: "معرّف الصلاحية مكرر في السجل",
  agent_role_policy_empty: "لا توجد أدوار مسموح بها للوكيل",
  capability_policy_invalid: "تعريف الصلاحية يفتقد أدوارًا أو أنواع موارد صالحة",
};
const STATE_LABELS: Record<string, string> = {
  queued: "انتظار",
  policy_checked: "فحص الصلاحيات",
  dispatched: "توجيه",
  succeeded: "نجاح",
  rejected: "رفض",
  failed: "فشل",
  timed_out: "انتهاء المهلة",
  cancelled: "إلغاء",
};

function AdminAiAgentControlPlanePage() {
  const [data, setData] = useState<ControlPlane | null>(null);
  const [message, setMessage] = useState("جارٍ تحميل سجل الوكلاء…");

  useEffect(() => {
    let active = true;
    void getAiAgentControlPlane().then((result) => {
      if (!active) return;
      if (result.ok) {
        setData(result);
        setMessage("");
      } else {
        setMessage("غير مصرح بعرض لوحة تحكم الوكلاء.");
      }
    }).catch(() => {
      if (active) setMessage("تعذر تحميل لوحة تحكم الوكلاء.");
    });
    return () => { active = false; };
  }, []);

  return (
    <main className="sw-page" dir="rtl" style={{ minHeight: "100vh", padding: "32px 20px" }}>
      <section style={{ width: "min(100%, 1120px)", margin: "0 auto", display: "grid", gap: 20 }}>
        <header>
          <p className="sw-overline">SWENETR / AI GOVERNANCE / CONTROL PLANE</p>
          <h1 style={{ margin: "8px 0" }}>سجل الوكلاء والصلاحيات</h1>
          <p style={{ opacity: 0.72 }}>عرض المكونات المسجلة وحالتها ونطاقها ومؤشرات استخدامها. هذه اللوحة للقراءة فقط ولا تمنح أو تعدّل صلاحيات.</p>
          <nav style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <a href="/admin/ai-tasks">سجل المهام</a>
            <a href="/admin/approvals">الموافقات</a>
          </nav>
        </header>

        {!data ? <p role="status">{message}</p> : (
          <>
            <section style={{ padding: 16, border: "1px solid currentColor", borderRadius: 12 }}>
              <strong>نطاق القياس:</strong> {data.metricsWindow === "latest_500_tasks" ? "آخر 500 مهمة كحد أقصى" : data.metricsWindow}
              {" · "}
              <strong>المهام المقروءة:</strong> {data.sampledTaskCount}
              {" · "}<strong>السجلات الصالحة:</strong> {data.validTaskCount}
              {" · "}<strong>مغلفات تالفة:</strong> {data.malformedEnvelopeCount}
              {" · "}<strong>حالات غير معروفة:</strong> {data.unknownStateCount}
            </section>

            <section style={{ padding: 16, border: "1px solid currentColor", borderRadius: 12, display: "grid", gap: 8 }}>
              <strong>سلامة ربط الصلاحيات بالوكلاء: {data.capabilityCoverage.configurationReady ? "متسق" : "يحتاج مراجعة"}</strong>
              <span>صلاحيات القراءة المسجلة: {data.capabilityCoverage.readCapabilityCount}</span>
              <span>صلاحيات قراءة بلا وكيل نشط: {data.capabilityCoverage.unassignedReadCapabilityIds.length}</span>
              <span>صلاحيات قراءة مرتبطة بأكثر من وكيل نشط: {data.capabilityCoverage.ambiguousReadCapabilityIds.length}</span>
              <span>تعريفات صلاحيات ذات معرّفات مكررة: {data.capabilityCoverage.ambiguousCapabilityDefinitionIds.length}</span>
              <span>صلاحيات غير مخصصة للقراءة مرتبطة بوكلاء: {data.capabilityCoverage.nonReadCapabilityAssignedIds.length}</span>
              <span>صلاحيات مرتبطة بوكلاء مع تفعيل التنفيذ: {data.capabilityCoverage.executionEnabledCapabilityIds.length}</span>
              <span>وكلاء لديهم أخطاء في إعداد الصلاحيات: {data.capabilityCoverage.agentsWithConfigurationIssues.length}</span>
              {data.capabilityCoverage.agentsWithConfigurationIssues.length > 0 && <ul style={{ margin: 0 }}>{data.capabilityCoverage.agentsWithConfigurationIssues.map((id) => <li key={id}><code>{id}</code></li>)}</ul>}
              {[...data.capabilityCoverage.unassignedReadCapabilityIds, ...data.capabilityCoverage.ambiguousReadCapabilityIds, ...data.capabilityCoverage.ambiguousCapabilityDefinitionIds, ...data.capabilityCoverage.nonReadCapabilityAssignedIds, ...data.capabilityCoverage.executionEnabledCapabilityIds].length > 0 && (
                <ul style={{ margin: 0 }}>
                  {[...data.capabilityCoverage.unassignedReadCapabilityIds, ...data.capabilityCoverage.ambiguousReadCapabilityIds, ...data.capabilityCoverage.ambiguousCapabilityDefinitionIds, ...data.capabilityCoverage.nonReadCapabilityAssignedIds, ...data.capabilityCoverage.executionEnabledCapabilityIds].map((id, index) => <li key={`${id}-${index}`}><code>{id}</code></li>)}
                </ul>
              )}
            </section>

            <section style={{ padding: 18, border: "1px solid currentColor", borderRadius: 14, display: "grid", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0 }}>الخريطة الكاملة لمنظومة الوكلاء ({data.ecosystem.length})</h2>
                <strong>{data.ecosystemIntegrity.valid ? "اتساق سجل المنظومة سليم" : "تعارض في سجل المنظومة"}</strong>
              </div>
              <p style={{ margin: 0, opacity: 0.72 }}>السجل يجمع الوكلاء العاملين حاليًا والوكلاء المخططين. وجود وكيل في الخريطة لا يمنحه صلاحية تشغيل أو وصولًا إلى البيانات.</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))", gap: 10 }}>
                {data.ecosystem.map((entry) => (
                  <article key={entry.id} style={{ padding: 12, border: "1px solid currentColor", borderRadius: 10, display: "grid", gap: 7 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      <strong>{entry.name}</strong>
                      <small>{entry.stage === "active" ? "عامل" : entry.stage === "foundation" ? "تأسيس" : "مخطط"}</small>
                    </div>
                    <small>{entry.domain} · {entry.autonomy === "read_only" ? "قراءة فقط" : entry.autonomy === "proposal_only" ? "اقتراحات فقط" : "اعتماد بشري إلزامي"}</small>
                    <p style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>{entry.purpose}</p>
                    <small>الاعتماديات: {entry.dependencies.join(" · ")}</small>
                    {entry.runtimeAgentId ? <code>Runtime: {entry.runtimeAgentId}</code> : <small>لا يوجد تسجيل تنفيذي أو صلاحيات مفعّلة</small>}
                  </article>
                ))}
              </div>
            </section>

            <section style={{ display: "grid", gap: 12 }}>
              <h2 style={{ margin: 0 }}>الوكلاء المسجلون ({data.agents.length})</h2>
              {data.agents.map((agent, agentIndex) => (
                <article key={`${agent.id}-${agentIndex}`} style={{ padding: 20, border: "1px solid currentColor", borderRadius: 14, display: "grid", gap: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div>
                      <h3 style={{ margin: 0 }}>{agent.name}</h3>
                      <code>{agent.id} · v{agent.version}</code>
                    </div>
                    <div style={{ display: "grid", gap: 4, textAlign: "left" }}>
                      <strong>{agent.lifecycle === "active" ? "نشط" : agent.lifecycle === "suspended" ? "موقوف" : "متقاعد"}</strong>
                      <strong>{agent.configurationReadiness.configurationReady ? "إعداد متسق" : "إعداد يحتاج مراجعة"}</strong>
                    </div>
                  </div>
                  <p style={{ margin: 0, opacity: 0.75 }}>
                    المجال: {agent.domain} · مستوى الثقة: {TRUST_LABELS[agent.trustLevel] ?? agent.trustLevel}
                    {" · "}الأدوار: {agent.allowedRoles.map((role) => ROLE_LABELS[role] ?? role).join("، ")}
                  </p>
                  <p style={{ margin: 0 }}>فحص اتساق الإعداد: {agent.configurationReadiness.configurationReady ? "اجتاز" : "لم يجتز"} · الصلاحيات المفحوصة: {agent.configurationReadiness.checkedCapabilityCount}</p>
                  {agent.configurationReadiness.issues.length > 0 && <ul style={{ margin: 0, color: "#b45309" }}>{agent.configurationReadiness.issues.map((issue) => <li key={issue}>{READINESS_ISSUE_LABELS[issue] ?? issue}</li>)}</ul>}
                  <p style={{ margin: 0 }}>السماح بالتأثيرات الجانبية: {agent.sideEffectsAllowed ? "نعم" : "لا"} · الحد الأقصى للموارد في المهمة: {agent.maxResourcesPerTask}</p>
                  <section aria-label="مؤشرات الوكيل المجمعة" style={{ display: "flex", gap: 14, flexWrap: "wrap", padding: 12, border: "1px solid currentColor", borderRadius: 10 }}>
                    <span>إجمالي المهام: {agent.recentTasks.total}</span>
                    <span>نجاح: {agent.recentTasks.states.succeeded ?? 0}</span>
                    <span>رفض: {agent.recentTasks.states.rejected ?? 0}</span>
                    <span>فشل: {agent.recentTasks.states.failed ?? 0}</span>
                    <span>قيد التنفيذ: {agent.recentTasks.inFlightCount}</span>
                    <strong>نسبة النجاح النهائية: {agent.recentTasks.successRatePercent === null ? "غير متاحة" : `${agent.recentTasks.successRatePercent}%`}</strong>
                  </section>
                  <div>
                    <strong>الصلاحيات المربوطة</strong>
                    <ul style={{ marginBottom: 0 }}>
                      {agent.capabilities.map((capability, capabilityIndex) => (
                        <li key={`${capability.capabilityId}-${capabilityIndex}`} style={{ marginBlock: 6 }}>
                          <code>{capability.capabilityId}</code>
                          {" · "}إجمالي آخر المهام: {capability.metrics.total}
                          {" · "}نجاح: {capability.metrics.states.succeeded ?? 0}
                          {" · "}رفض: {capability.metrics.states.rejected ?? 0}
                          {" · "}فشل: {capability.metrics.states.failed ?? 0}
                          {" · "}قيد التنفيذ: {capability.metrics.inFlightCount}
                          {" · "}نسبة النجاح النهائية: {capability.metrics.successRatePercent === null ? "غير متاحة" : `${capability.metrics.successRatePercent}%`}
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              ))}
            </section>

            <section style={{ display: "grid", gap: 12 }}>
              <h2 style={{ margin: 0 }}>سجل الصلاحيات ({data.capabilities.length})</h2>
              <div style={{ overflowX: "auto", border: "1px solid currentColor", borderRadius: 12 }}>
                <table style={{ width: "100%", minWidth: 820, borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      {["الصلاحية", "النمط", "المخاطر", "النطاق", "الأدوار", "عدد المهام", "قيد التنفيذ", "نسبة النجاح النهائية"].map((label) => (
                        <th key={label} scope="col" style={{ textAlign: "right", padding: 12, borderBottom: "1px solid currentColor" }}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.capabilities.map((capability, capabilityIndex) => (
                      <tr key={`${capability.id}-${capabilityIndex}`}>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>
                          <code>{capability.id}</code>
                          <div style={{ fontSize: 12, opacity: 0.7 }}>{capability.description}</div>
                        </td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{MODE_LABELS[capability.mode] ?? capability.mode}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{capability.risk}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{capability.scope === "public" ? "عام" : "الحساب نفسه"}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{capability.allowedRoles.map((role) => ROLE_LABELS[role] ?? role).join("، ")}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{capability.recentTasks.total}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{capability.recentTasks.inFlightCount}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{capability.recentTasks.successRatePercent === null ? "—" : `${capability.recentTasks.successRatePercent}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <p style={{ fontSize: 13, opacity: 0.68 }}>مؤشرات الاستخدام محسوبة من آخر 500 مهمة فقط. نسبة النجاح = المهام الناجحة ÷ النتائج النهائية (نجاح أو رفض أو فشل أو انتهاء مهلة أو إلغاء)، ولا تدخل المهام الجارية في المقام. السجلات ذات المغلفات غير الصالحة أو الحالات غير المعروفة مستبعدة من مؤشرات الصلاحيات وتظهر في ملخص جودة البيانات. فحص الجاهزية هنا يتحقق من اتساق سجل الوكلاء مع سجل الصلاحيات فقط، ولا يقيس صحة العمال أو قاعدة البيانات أو مزود خارجي. حالة الوكيل والتفويض ثابتتان في سجل المصدر؛ لا توجد أزرار إيقاف أو تعديل صلاحيات في هذه النسخة.</p>
          </>
        )}
      </section>
    </main>
  );
}
