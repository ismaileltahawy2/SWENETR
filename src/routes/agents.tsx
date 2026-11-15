import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getAgentControlPlaneOverview } from "@/lib/api/agent-control-plane.functions";

export const Route = createFileRoute("/agents")({ component: AgentControlPlanePage });

type Overview = Awaited<ReturnType<typeof getAgentControlPlaneOverview>>;

function AgentControlPlanePage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

      {overview && (
        <>
          <section className="sw-dashboard-state">
            <h2>تعريفات الوكلاء</h2>
            {overview.agents.length === 0 ? (
              <p>لا توجد تعريفات مسجلة بعد.</p>
            ) : (
              <div className="sw-table-wrap">
                <table className="sw-data-table">
                  <thead><tr><th>المعرف</th><th>الوكيل</th><th>النطاق</th><th>الإصدار</th><th>الحالة</th><th>حد المخاطر</th></tr></thead>
                  <tbody>
                    {overview.agents.map((agent) => (
                      <tr key={String(agent.agent_id)}>
                        <td>{String(agent.agent_key)}</td>
                        <td>{String(agent.display_name)}</td>
                        <td>{String(agent.domain_key)}</td>
                        <td>{String(agent.agent_version)}</td>
                        <td>{String(agent.lifecycle_state)}</td>
                        <td>{String(agent.risk_ceiling)}</td>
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
                  <thead><tr><th>القدرة</th><th>المورد / العملية</th><th>التصنيف</th><th>المخاطر</th><th>الموافقة</th><th>الإصدار</th><th>الحالة</th></tr></thead>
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
