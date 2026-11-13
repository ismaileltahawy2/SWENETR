import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getAccount, logoutAccount, prepareAiSupplierWorkspace } from "@/lib/api/commerce.functions";
import { workspacePathForRole } from "@/lib/auth/workspace-routing";

export const Route = createFileRoute("/supplier")({ component: SupplierWorkspacePage });

function SupplierWorkspacePage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [preparation, setPreparation] = useState<Awaited<ReturnType<typeof prepareAiSupplierWorkspace>> | null>(null);
  const [preparationError, setPreparationError] = useState("");

  useEffect(() => {
    let active = true;
    void getAccount().then(async ({ user }) => {
      if (!active) return;
      if (!user) {
        window.location.replace("/login?role=supplier");
        return;
      }
      if (user.role !== "supplier") {
        window.location.replace(workspacePathForRole(user.role));
        return;
      }
      const createdAt = new Date();
      const expiresAt = new Date(createdAt.getTime() + 5 * 60 * 1000);
      try {
        const proposal = await prepareAiSupplierWorkspace({
          data: {
            schemaVersion: 1,
            taskId: crypto.randomUUID(),
            parentTaskId: null,
            principal: { kind: "human", id: user.id },
            tenantId: user.id,
            intent: "supplier.workspace.prepare",
            mode: "prepare",
            resourceScope: [{ type: "supplier_workspace", id: user.id, tenantId: user.id }],
            capabilityIds: ["supplier.workspace.prepare"],
            policyVersion: "supplier-workspace-v1",
            correlationId: crypto.randomUUID(),
            createdAt: createdAt.toISOString(),
            expiresAt: expiresAt.toISOString(),
          },
        });
        if (!active) return;
        if (proposal.ok) setPreparation(proposal);
        else setPreparationError("تعذر تجهيز مقترح مساحة المورد: " + proposal.reason);
      } catch {
        if (active) setPreparationError("تعذر الاتصال بخدمة تجهيز مساحة المورد.");
      }
      if (active) setLoading(false);
    }).catch(() => {
      if (active) {
        setError("تعذر التحقق من جلسة الحساب. حاول تحديث الصفحة.");
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, []);

  async function signOut() {
    setSigningOut(true);
    try {
      await logoutAccount();
      window.location.assign("/");
    } catch {
      setError("تعذر تسجيل الخروج الآن. حاول مرة أخرى.");
      setSigningOut(false);
    }
  }

  return (
    <main className="sw-page" dir="rtl">
      <header className="sw-nav">
        <a className="sw-brand" href="/">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <nav aria-label="تنقل المورد">
          <a className="sw-nav-cta" href="/">العودة إلى المتجر</a>
          <button type="button" className="sw-nav-cta" onClick={() => void signOut()} disabled={signingOut}>
            {signingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
          </button>
        </nav>
      </header>
      <section className="sw-section" aria-labelledby="supplier-workspace-title">
        <p className="sw-overline">SUPPLIER WORKSPACE</p>
        <h1 id="supplier-workspace-title">مساحة المورد</h1>
        {loading ? <p role="status">جارٍ التحقق من الحساب...</p> : null}
        {error ? <p role="alert">{error}</p> : null}
        {!loading && !error ? (
          <section className="sw-auth-card">
            <h2>تم تفعيل حساب المورد</h2>
            <p>حسابك مسجل بدور المورد، لكن عمليات عروض التوريد وإدارة الطاقة والطلبات المخصصة للمورد لم تُفعّل بعد.</p>
            <p>لن نعرض لك أدوات بيع التاجر أو مخزونه باعتبارها أدوات توريد؛ فهما مساران مختلفان ويحتاج كل منهما إلى صلاحيات وقواعد مستقلة.</p>
            <p>سيتم إظهار وظائف المورد هنا بعد اعتماد دورة التوريد وحدود المسؤولية والتحقق المطلوبة.</p>
            {preparationError ? <p role="status">{preparationError}</p> : null}
            {preparation?.ok ? (
              <section aria-labelledby="supplier-readiness-title">
                <h3 id="supplier-readiness-title">حالة جاهزية المساحة</h3>
                <p>الحالة: {preparation.workspace.readiness === "profile_only" ? "بيانات الحساب الأساسية فقط" : preparation.workspace.readiness}</p>
                <p>المتاح حاليًا: مراجعة بيانات الحساب.</p>
                <h3>ما لم يتم تفعيله بعد</h3>
                <ul>
                  {preparation.workspace.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
                </ul>
                <p>الأدوات التالية محجوبة حاليًا: {preparation.workspace.blockedActions.join("، ")}.</p>
                <p>هذا مقترح تحضيري غير محفوظ؛ لم يتم إنشاء عروض أو تعديل مخزون أو قبول طلبات.</p>
              </section>
            ) : null}
            <a className="sw-button sw-button-gold" href="/">استكشاف المتجر</a>
          </section>
        ) : null}
      </section>
    </main>
  );
}
