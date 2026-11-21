import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { listRecentAiTasks } from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/admin/ai-tasks/")({
  component: AdminAiTaskIndexPage,
});

type TaskListResult = Awaited<ReturnType<typeof listRecentAiTasks>>;
type TaskList = Extract<TaskListResult, { ok: true }>;

function AdminAiTaskIndexPage() {
  const [data, setData] = useState<TaskList | null>(null);
  const [message, setMessage] = useState("جارٍ تحميل المهام…");

  useEffect(() => {
    let active = true;
    void listRecentAiTasks().then((result) => {
      if (!active) return;
      if (result.ok) {
        setData(result);
        setMessage("");
      } else {
        setMessage("غير مصرح بعرض سجل مهام الذكاء الاصطناعي.");
      }
    }).catch(() => {
      if (active) setMessage("تعذر تحميل سجل المهام.");
    });
    return () => { active = false; };
  }, []);

  return (
    <main className="sw-page" dir="rtl" style={{ minHeight: "100vh", padding: "32px 20px" }}>
      <section style={{ width: "min(100%, 1100px)", margin: "0 auto", display: "grid", gap: 18 }}>
        <header>
          <p className="sw-overline">SWENETR / AI GOVERNANCE</p>
          <h1 style={{ margin: "8px 0" }}>مركز مهام الذكاء الاصطناعي</h1>
          <p style={{ opacity: 0.72 }}>متابعة المهام وحالاتها ونتائجها وخططها وسجل الموافقات من مصدر واحد.</p>
          <nav style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <a href="/admin/approvals">الموافقات المعلقة</a>
            <a href="/admin/ai-tasks">تحديث القائمة</a>
            <a href="/admin/product-identity-review">مراجعة هوية المنتجات</a>
          </nav>
        </header>

        {!data ? <p role="status">{message}</p> : (
          <>
            <p>عدد المهام المعروضة: {data.tasks.length} · آخر 100 مهمة محفوظة</p>
            {data.tasks.length === 0 ? <p>لا توجد مهام مسجلة حتى الآن.</p> : (
              <div style={{ overflowX: "auto", border: "1px solid currentColor", borderRadius: 14 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
                  <thead>
                    <tr>
                      {["المهمة / النية", "الحالة", "النمط", "النتيجة", "الخطة", "الموافقة", "تاريخ الإنشاء"].map((label) => (
                        <th key={label} scope="col" style={{ textAlign: "right", padding: 12, borderBottom: "1px solid currentColor" }}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.tasks.map((task) => (
                      <tr key={task.taskId}>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>
                          <a href={"/admin/ai-tasks/" + task.taskId}>{task.intent}</a>
                          <div style={{ fontSize: 12, opacity: 0.68, overflowWrap: "anywhere" }}>{task.taskId}</div>
                        </td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{task.state} · {task.version}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{task.mode}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{task.resultStatus ?? "—"}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{task.hasPlan ? "محفوظة" : "—"}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor" }}>{task.approvalStatus ?? "—"}</td>
                        <td style={{ padding: 12, borderBottom: "1px solid currentColor", whiteSpace: "nowrap" }}>
                          {new Date(task.createdAt).toLocaleString("ar-EG")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
