import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getAccount, logoutAccount } from "@/lib/api/commerce.functions";
import { workspacePathForRole } from "@/lib/auth/workspace-routing";

export const Route = createFileRoute("/supplier")({ component: SupplierWorkspacePage });

function SupplierWorkspacePage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    void getAccount().then(({ user }) => {
      if (!active) return;
      if (!user) {
        window.location.replace("/login?role=supplier");
        return;
      }
      if (user.role !== "supplier") {
        window.location.replace(workspacePathForRole(user.role));
        return;
      }
      setLoading(false);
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
            <a className="sw-button sw-button-gold" href="/">استكشاف المتجر</a>
          </section>
        ) : null}
      </section>
    </main>
  );
}
