import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getAiTaskAudit } from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/admin/ai-tasks/$taskId")({
  component: AdminAiTaskAuditPage,
});

type AuditResult = Awaited<ReturnType<typeof getAiTaskAudit>>;
type Audit = Extract<AuditResult, { ok: true }>;

function AdminAiTaskAuditPage() {
  const { taskId } = Route.useParams();
  const [audit, setAudit] = useState<Audit | null>(null);
  const [message, setMessage] = useState("جارٍ تحميل سجل المهمة…");

  useEffect(() => {
    let active = true;
    void getAiTaskAudit({ data: { taskId } }).then((result) => {
      if (!active) return;
      if (result.ok) {
        setAudit(result);
        setMessage("");
      } else {
        setMessage(result.reason === "not_authorized"
          ? "غير مصرح بعرض سجل المهمة."
          : "تعذر العثور على سجل المهمة.");
      }
    }).catch(() => {
      if (active) setMessage("تعذر تحميل سجل المهمة.");
    });
    return () => { active = false; };
  }, [taskId]);

  if (!audit) {
    return <main className="sw-page" dir="rtl" style={{ minHeight: "100vh", padding: 32 }}>
      <p role="status">{message}</p>
      <a href="/admin/ai-tasks">كل المهام</a> · <a href="/admin/approvals">العودة إلى قائمة الموافقات</a>
    </main>;
  }

  const { task } = audit;
  return (
    <main className="sw-page" dir="rtl" style={{ minHeight: "100vh", padding: "32px 20px" }}>
      <section style={{ width: "min(100%, 1040px)", margin: "0 auto", display: "grid", gap: 18 }}>
        <header>
          <p className="sw-overline">SWENETR / AI GOVERNANCE / AUDIT</p>
          <h1 style={{ margin: "8px 0" }}>سجل المهمة ومسارها</h1>
          <p style={{ opacity: 0.7, overflowWrap: "anywhere" }}>{task.taskId}</p>
          <a href="/admin/approvals">العودة إلى قائمة الموافقات</a>
        </header>

        <section style={{ padding: 22, border: "1px solid currentColor", borderRadius: 16 }}>
          <h2>تعريف المهمة</h2>
          <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 14 }}>
            <div><dt>الحالة الحالية</dt><dd>{task.state} · الإصدار {task.version}</dd></div>
            <div><dt>النية</dt><dd>{task.intent}</dd></div>
            <div><dt>النمط</dt><dd>{task.mode}</dd></div>
            <div><dt>المستأجر</dt><dd>{task.tenantId}</dd></div>
            <div><dt>صاحب المهمة</dt><dd>{task.principal.kind} / {task.principal.id}</dd></div>
            <div><dt>السياسة</dt><dd>{task.policyVersion}</dd></div>
            <div><dt>الإنشاء</dt><dd>{new Date(task.createdAt).toLocaleString("ar-EG")}</dd></div>
            <div><dt>الانتهاء</dt><dd>{new Date(task.expiresAt).toLocaleString("ar-EG")}</dd></div>
          </dl>
          <h3>نطاق الموارد</h3>
          <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(task.resourceScope, null, 2)}</pre>
          <h3>الصلاحيات المطلوبة</h3>
          <ul>{task.capabilityIds.map((id) => <li key={id}>{id}</li>)}</ul>
        </section>

        <section style={{ padding: 22, border: "1px solid currentColor", borderRadius: 16 }}>
          <h2>تاريخ انتقالات الحالة</h2>
          {audit.events.length === 0 ? <p>لا توجد أحداث مسجلة.</p> : (
            <ol style={{ display: "grid", gap: 14 }}>
              {audit.events.map((event) => (
                <li key={event.version}>
                  <strong>{event.from_state ?? "بداية"} ← {event.to_state}</strong>
                  <div>الإصدار {event.version} · {event.reason_code}</div>
                  <div>الفاعل: {event.actor_kind} / {event.actor_id}</div>
                  <time>{new Date(event.occurred_at).toLocaleString("ar-EG")}</time>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section style={{ padding: 22, border: "1px solid currentColor", borderRadius: 16 }}>
          <h2>مقترح الإجراء الثابت</h2>
          {audit.actionManifest ? (
            <>
              <p>النوع: {audit.actionManifest.actionType} · الصلاحية: {audit.actionManifest.capabilityId}</p>
              <p>المورد: {audit.actionManifest.resourceType} / {audit.actionManifest.resourceId}</p>
              <p>الإصدار المتوقع: {audit.actionManifest.expectedVersion ?? "غير محدد"}</p>
              <p style={{ overflowWrap: "anywhere" }}>بصمة المقترح: {audit.actionManifest.digest}</p>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(audit.actionManifest.payload, null, 2)}</pre>
              <p>قابل للتنفيذ آليًا: لا. السجل يثبت المقترح فقط ولا يطلق أي أمر تجاري.</p>
            </>
          ) : <p>لا يوجد مقترح إجراء محفوظ لهذه المهمة.</p>}
        </section>

        <section style={{ padding: 22, border: "1px solid currentColor", borderRadius: 16 }}>
          <h2>الموافقة البشرية</h2>
          {audit.approval ? (
            <>
              <p>المعتمد: {audit.approval.approver_id}</p>
              <p>الحالة: {audit.approval.status}</p>
              <p>وقت الاعتماد: {new Date(audit.approval.approved_at).toLocaleString("ar-EG")}</p>
              <p>انتهاء الصلاحية: {new Date(audit.approval.expires_at).toLocaleString("ar-EG")}</p>
              <p>وقت الاستهلاك: {audit.approvalConsumedAt
                ? new Date(audit.approvalConsumedAt).toLocaleString("ar-EG")
                : "لم تُستهلك"}</p>
              <p style={{ overflowWrap: "anywhere" }}>بصمة المقترح المعتمد: {audit.approval.action_digest}</p>
            </>
          ) : <p>لا توجد موافقة مسجلة.</p>}
        </section>

        <section style={{ padding: 22, border: "1px solid currentColor", borderRadius: 16 }}>
          <h2>خطة الإجراء</h2>
          {audit.plan ? (
            <>
              <p>الخطة محفوظة وغير قابلة للتعديل. التنفيذ الفعلي: غير متاح.</p>
              <p style={{ overflowWrap: "anywhere" }}>البصمة: {audit.plan.digest}</p>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(audit.plan.document, null, 2)}</pre>
            </>
          ) : <p>لا توجد خطة محفوظة.</p>}
        </section>

        <section style={{ padding: 22, border: "1px solid currentColor", borderRadius: 16 }}>
          <h2>نتيجة المهمة</h2>
          {audit.result ? (
            <>
              <p>الحالة: {audit.result.status}</p>
              <p>وقت التسجيل: {new Date(audit.result.producedAt).toLocaleString("ar-EG")}</p>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(audit.result.document, null, 2)}</pre>
              <p>النتيجة المحفوظة تمثل ادعاءات ومراجع المهمة؛ لا تُعد وحدها إثباتًا مستقلًا لصحة البيانات.</p>
            </>
          ) : <p>لا توجد نتيجة مسجلة.</p>}
        </section>
      </section>
    </main>
  );
}
