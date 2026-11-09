import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getAccount, logoutAccount } from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/account")({ component: AccountPage });

function AccountPage() {
  const [user, setUser] = useState<Awaited<ReturnType<typeof getAccount>>["user"]>(null);
  const [language, setLanguage] = useState<"ar" | "en">("ar");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const en = language === "en";
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("swenetr-language");
      if (saved === "en" || saved === "ar") setLanguage(saved);
    } catch { /* Keep Arabic default. */ }
    void getAccount().then(result => {
      if (!result.user) {
        window.location.replace("/login");
        return;
      }
      if (result.user.role === "merchant") {
        window.location.replace("/dashboard");
        return;
      }
      setUser(result.user);
    }).catch(() => { let useEnglish = false; try { useEnglish = window.localStorage.getItem("swenetr-language") === "en"; } catch { /* Keep Arabic fallback. */ } setMessage(useEnglish ? "Could not load account details. Please try again." : "تعذر تحميل بيانات الحساب. حاول مرة أخرى."); })
      .finally(() => setLoading(false));
  }, []);
  async function copyCode() {
    if (!user?.referral_code) return;
    try {
      await navigator.clipboard.writeText(user.referral_code);
      setMessage(en ? "Referral code copied." : "تم نسخ كود الإحالة.");
    } catch {
      setMessage(en ? "Select and copy the code manually." : "حدد الكود وانسخه يدويًا.");
    }
  }
  async function signOut() {
    await logoutAccount();
    window.location.replace("/");
  }
  return <main className="sw-page sw-auth-page" dir={en ? "ltr" : "rtl"}>
    <header className="sw-nav">
      <a className="sw-brand" href="/"><img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network"/></a>
      <a className="sw-nav-cta" href="/">{en ? "Back to store ↗" : "العودة للمتجر ↗"}</a>
    </header>
    <section className="sw-auth-layout">
      <div className="sw-auth-story">
        <p className="sw-overline">YOUR TRADE. YOUR NETWORK.</p>
        <h1>{en ? <>Your account.<br/><em>Your network.</em></> : <>حسابك.<br/><em>شبكتك.</em></>}</h1>
        <p>{en ? "Keep your referral code handy and share it when you recommend SWENETR to someone." : "احتفظ بكود الإحالة الخاص بك وشاركه عندما ترشّح شبكة SWENETR لشخص آخر."}</p>
        <div className="sw-auth-ornament" aria-hidden="true"><span/><span/><span/><i/></div>
      </div>
      <section className="sw-auth-card">
        <div className="sw-console-top"><div><span className="sw-console-live"/> {en ? "Account workspace" : "مساحة الحساب"}</div><span>{en ? "Secure access" : "وصول آمن"}</span></div>
        {loading ? <p>{en ? "Loading account..." : "جارٍ تحميل الحساب..."}</p> : user ? <>
          <p className="sw-overline">{en ? "ACCOUNT HOLDER" : "صاحب الحساب"}</p>
          <h2>{user.full_name}</h2>
          <p>{user.email}</p>
          <p>{en ? "Account type" : "نوع الحساب"}: {user.role === "supplier" ? (en ? "Supplier" : "مورد") : (en ? "Customer" : "عميل")}</p>
          <div className="sw-form">
            <label>{en ? "Your referral code" : "كود الإحالة الخاص بك"}
              <input readOnly value={user.referral_code || (en ? "No active code" : "لا يوجد كود مفعّل")} onFocus={e => e.currentTarget.select()} aria-label={en ? "Your referral code" : "كود الإحالة الخاص بك"}/>
            </label>
            <button className="sw-button sw-button-gold sw-submit" type="button" disabled={!user.referral_code} onClick={() => void copyCode()}>{en ? "Copy referral code" : "نسخ كود الإحالة"} ↗</button>
          </div>
          <p className="sw-form-foot">{en ? "Only use active codes. Referral rewards apply only when the order qualifies under SWENETR rules." : "استخدم الأكواد المفعّلة فقط. تُحتسب مكافآت الإحالة للطلبات المؤهلة وفق قواعد SWENETR."}</p>
          <button className="sw-secondary-link" type="button" onClick={() => void signOut()}>{en ? "Sign out" : "تسجيل الخروج"}</button>
        </> : <p role="alert">{message || (en ? "Account details unavailable." : "بيانات الحساب غير متاحة.")}</p>}
        {message && !loading && <p role="status">{message}</p>}
        <div className="sw-auth-card-foot">{en ? "Smart Trade Network" : "شبكة تجارة ذكية"}</div>
      </section>
    </section>
  </main>;
}
