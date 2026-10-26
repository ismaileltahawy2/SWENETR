import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { getAccount, loginAccount, registerAccount } from "@/lib/api/commerce.functions";

type AccountRole = "merchant" | "supplier" | "customer";

function isAccountRole(value: unknown): value is AccountRole {
  return value === "merchant" || value === "supplier" || value === "customer";
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    role: isAccountRole(search.role) ? search.role : undefined,
  }),
  component: LoginPage,
});

function LoginPage() {
  const { role: requestedRole } = Route.useSearch();
  const [mode, setMode] = useState<"login" | "register">("register");
  const [role, setRole] = useState<AccountRole>(requestedRole ?? "merchant");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const f = new FormData(event.currentTarget);

    try {
      const result =
        mode === "register"
          ? await registerAccount({
              data: {
                fullName: String(f.get("fullName") || ""),
                email: String(f.get("email") || ""),
                password: String(f.get("password") || ""),
                role,
              },
            })
          : await loginAccount({
              data: {
                email: String(f.get("email") || ""),
                password: String(f.get("password") || ""),
              },
            });

      if (result.ok) {
        window.location.assign(result.user.role === "merchant" ? "/dashboard" : "/");
      } else {
        setMessage(result.message);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذر إتمام العملية. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void getAccount()
      .then((r) => {
        if (r.user) {
          window.location.replace(r.user.role === "merchant" ? "/dashboard" : "/");
        }
      })
      .catch(() => undefined);
  }, []);

  return (
    <main className="sw-page sw-auth-page" dir="rtl">
      <header className="sw-nav">
        <a className="sw-brand" href="/">
          <img
            className="sw-wordmark-image"
            src="/brand/swenetr-wordmark.svg"
            alt="SWENETR — Smart Trade Network"
          />
        </a>
        <a className="sw-nav-cta" href="/">العودة للرئيسية ↗</a>
      </header>
      <section className="sw-auth-layout">
        <div className="sw-auth-story">
          <p className="sw-overline">YOUR TRADE. YOUR NETWORK.</p>
          <h1>كل فرصة<br />تبدأ من <em>هنا.</em></h1>
          <p>بوابة موحدة للتجار والموردين والعملاء، بتجربة واضحة وهوية مستوحاة من الهندسة العربية بالأسود والذهبي.</p>
          <div className="sw-auth-ornament" aria-hidden="true">
            <span /><span /><span /><i />
          </div>
          <div className="sw-auth-points">
            <span>◇ شبكة تجارة ذكية</span>
            <span>◇ مساحة عمل حسب نوع الحساب</span>
            <span>◇ حماية أساسية للحساب</span>
          </div>
        </div>
        <section className="sw-auth-card">
          <div className="sw-console-top">
            <div><span className="sw-console-live" /> بوابة الحساب</div>
            <span>تسجيل آمن</span>
          </div>
          <div className="sw-auth-tabs">
            <button
              type="button"
              className={mode === "register" ? "active" : ""}
              onClick={() => { setMode("register"); setMessage(""); }}
            >
              إنشاء حساب
            </button>
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => { setMode("login"); setMessage(""); }}
            >
              تسجيل الدخول
            </button>
          </div>
          <form className="sw-form" onSubmit={submit}>
            {mode === "register" && (
              <label>
                الاسم الكامل
                <input name="fullName" required minLength={2} maxLength={90} placeholder="اسمك أو اسم نشاطك" />
              </label>
            )}
            <label>
              البريد الإلكتروني
              <input name="email" type="email" required autoComplete="email" placeholder="name@example.com" />
            </label>
            <label>
              كلمة المرور
              <input
                name="password"
                type="password"
                required
                minLength={mode === "register" ? 10 : 1}
                maxLength={128}
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                placeholder={mode === "register" ? "10 أحرف على الأقل" : "أدخل كلمة المرور"}
              />
            </label>
            {mode === "register" && (
              <fieldset className="sw-role-picker">
                <legend>نوع الحساب</legend>
                <label>
                  <input type="radio" name="role" checked={role === "merchant"} onChange={() => setRole("merchant")} /> تاجر
                </label>
                <label>
                  <input type="radio" name="role" checked={role === "supplier"} onChange={() => setRole("supplier")} /> مورد
                </label>
                <label>
                  <input type="radio" name="role" checked={role === "customer"} onChange={() => setRole("customer")} /> عميل
                </label>
              </fieldset>
            )}
            <button className="sw-button sw-button-gold sw-submit" disabled={busy}>
              {busy ? "جارٍ المعالجة..." : mode === "register" ? "إنشاء حساب مجاني" : "تسجيل الدخول"} <span>↗</span>
            </button>
            {message && <p className="sw-auth-error" role="alert">{message}</p>}
            <p className="sw-form-foot">لن تُعرض كلمة المرور داخل لوحة التحكم. استخدم كلمة مرور قوية لا تستخدمها في مواقع أخرى.</p>
          </form>
          <div className="sw-auth-card-foot">شبكة تجارة ذكية</div>
        </section>
      </section>
    </main>
  );
}
