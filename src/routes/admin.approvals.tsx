import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  approveAiTask,
  listPendingAiTaskApprovals,
} from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/admin/approvals")({
  component: AdminAiApprovalsPage,
});

type QueueResult = Awaited<ReturnType<typeof listPendingAiTaskApprovals>>;
type PendingTask = Extract<QueueResult, { ok: true }>["tasks"][number];

function AdminAiApprovalsPage() {
  const [tasks, setTasks] = useState<PendingTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [authorized, setAuthorized] = useState<boolean | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await listPendingAiTaskApprovals();
      setAuthorized(result.ok);
      setTasks(result.ok ? result.tasks : []);
      if (!result.ok) setMessage("هذه الصفحة متاحة للمراجع الإداري المخوّل فقط.");
    } catch {
      setMessage("تعذر تحميل قائمة الموافقات. لم يتم تنفيذ أي إجراء.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function approve(task: PendingTask) {
    if (busyTaskId) return;
    setBusyTaskId(task.taskId);
    setMessage("");
    try {
      const result = await approveAiTask({
        data: {
          taskId: task.taskId,
          approvalId: task.approvalId,
          resourceType: task.resourceType,
          resourceId: task.resourceId,
          policyVersion: task.policyVersion,
          expiresAt: task.expiresAt,
        },
      });
      if (result.ok) {
        setMessage("تم تسجيل الموافقة البشرية وربطها بالمهمة. لم يتم تنفيذ الإجراء التجاري.");
        await refresh();
      } else {
        setMessage("لم تُسجّل الموافقة: " + result.reason);
      }
    } catch {
      setMessage("تعذر تسجيل الموافقة. لم يتم تنفيذ الإجراء التجاري.");
    } finally {
      setBusyTaskId(null);
    }
  }

  return (
    <main className="sw-page" dir="rtl" style={{ minHeight: "100vh", padding: "32px 20px" }}>
      <section style={{ width: "min(100%, 980px)", margin: "0 auto" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div>
            <p className="sw-overline">SWENETR / AI GOVERNANCE</p>
            <h1 style={{ margin: "8px 0" }}>مراجعة موافقات الذكاء الاصطناعي</h1>
            <a href="/admin/ai-tasks">فتح مركز جميع المهام</a>
            <a href="/admin/product-identity-review">مراجعة هوية المنتجات</a>
            <p style={{ opacity: 0.75, margin: 0 }}>مراجعة بشرية مستقلة لمقترح إجراء محدد، بعد عرض الحمولة وبصمتها المحفوظتين.</p>
          </div>
          <button type="button" className="sw-nav-cta" onClick={() => void refresh()} disabled={loading}>
            تحديث القائمة
          </button>
        </header>

        {message && <p role="status" aria-live="polite" style={{ marginTop: 20 }}>{message}</p>}
        {loading ? (
          <p role="status" style={{ marginTop: 28 }}>جارٍ تحميل المهام المنتظرة…</p>
        ) : authorized === false ? (
          <section style={{ marginTop: 28, padding: 24, border: "1px solid currentColor", borderRadius: 16 }}>
            <h2>غير مصرح بالدخول</h2>
            <p>تتطلب هذه المساحة جلسة مستخدم مرتبطة بهوية المراجع الإداري المحفوظة في إعدادات الخادم.</p>
          </section>
        ) : tasks.length === 0 ? (
          <section style={{ marginTop: 28, padding: 24, border: "1px solid currentColor", borderRadius: 16 }}>
            <h2>لا توجد مهام تنتظر الموافقة</h2>
            <p>ستظهر هنا المهام التي وصلت إلى مرحلة انتظار الاعتماد البشري ولم تُسجّل لها موافقة بعد.</p>
          </section>
        ) : (
          <div style={{ display: "grid", gap: 16, marginTop: 28 }}>
            {tasks.map((task) => (
              <article key={task.taskId} style={{ padding: 22, border: "1px solid currentColor", borderRadius: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <h2 style={{ margin: 0 }}>{task.intent}</h2>
                  <span style={{ opacity: 0.7 }}>بانتظار المراجعة</span>
                </div>
                <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: "12px 24px", margin: "18px 0" }}>
                  <div><dt style={{ opacity: 0.65 }}>معرّف المهمة</dt><dd style={{ overflowWrap: "anywhere", margin: "4px 0" }}>{task.taskId}</dd></div>
                  <div><dt style={{ opacity: 0.65 }}>مقدم الطلب</dt><dd style={{ margin: "4px 0" }}>{task.requesterId}</dd></div>
                  <div><dt style={{ opacity: 0.65 }}>المورد</dt><dd style={{ margin: "4px 0" }}>{task.resourceType} / {task.resourceId}</dd></div>
                  <div><dt style={{ opacity: 0.65 }}>نوع الإجراء المقترح</dt><dd style={{ margin: "4px 0" }}>{task.actionType}</dd></div>
                  <div><dt style={{ opacity: 0.65 }}>الصلاحية المطلوبة</dt><dd style={{ margin: "4px 0" }}>{task.capabilityId}</dd></div>
                  <div><dt style={{ opacity: 0.65 }}>بصمة المقترح</dt><dd style={{ margin: "4px 0", overflowWrap: "anywhere" }}>{task.manifestDigest}</dd></div>
                  <div><dt style={{ opacity: 0.65 }}>إصدار السياسة</dt><dd style={{ margin: "4px 0" }}>{task.policyVersion}</dd></div>
                  <div><dt style={{ opacity: 0.65 }}>انتهاء صلاحية المهمة</dt><dd style={{ margin: "4px 0" }}>{new Date(task.expiresAt).toLocaleString("ar-EG")}</dd></div>
                </dl>
                <details style={{ margin: "12px 0" }}>
                  <summary>عرض حمولة الإجراء المقترح</summary>
                  <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", padding: 12, border: "1px solid currentColor", borderRadius: 10 }}>{JSON.stringify(task.proposedPayload, null, 2)}</pre>
                </details>
                <p><a href={"/admin/ai-tasks/" + task.taskId}>فتح سجل المهمة الكامل</a></p>
                <p style={{ fontSize: 13, opacity: 0.7 }}>الموافقة مرتبطة ببصمة المقترح المعروض. لا يوجد منفّذ إجراءات مفعّل، ولن تُنفّذ الحمولة التجارية بعد تسجيل الموافقة.</p>
                {!task.approvalEligible && <p role="status">لا يمكن اعتماد هذا المقترح حاليًا: لا يوجد عقد أمر تجاري مسجل ومطابق مع صلاحية تنفيذ لهذا النوع من الإجراءات.</p>}
                <button
                  type="button"
                  className="sw-nav-cta"
                  disabled={!task.approvalEligible || busyTaskId !== null || Date.parse(task.expiresAt) <= Date.now()}
                  onClick={() => void approve(task)}
                >
                  {busyTaskId === task.taskId ? "جارٍ تسجيل الموافقة…" : "اعتماد المهمة"}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
