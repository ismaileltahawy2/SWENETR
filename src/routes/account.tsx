import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  getAccount,
  getMyDisplayCurrencyPreference,
  logoutAccount,
  setMyDisplayCurrencyPreference,
} from "@/lib/api/commerce.functions";
import { CUSTOMER_DISPLAY_CURRENCY_CODES, type CustomerDisplayCurrency } from "@/lib/commerce/customer-display-currency";

export const Route = createFileRoute("/account")({ component: AccountPage });

const CURRENCY_LABELS: Record<CustomerDisplayCurrency, string> = {
  EGP: "الجنيه المصري (EGP)",
  USD: "الدولار الأمريكي (USD)",
  EUR: "اليورو (EUR)",
  GBP: "الجنيه الإسترليني (GBP)",
  CAD: "الدولار الكندي (CAD)",
  DKK: "الكرونة الدنماركية (DKK)",
  NOK: "الكرونة النرويجية (NOK)",
  SEK: "الكرونة السويدية (SEK)",
  CHF: "الفرنك السويسري (CHF)",
  JPY: "الين الياباني (JPY)",
  SAR: "الريال السعودي (SAR)",
  KWD: "الدينار الكويتي (KWD)",
  AED: "الدرهم الإماراتي (AED)",
  AUD: "الدولار الأسترالي (AUD)",
  BHD: "الدينار البحريني (BHD)",
  OMR: "الريال العُماني (OMR)",
  QAR: "الريال القطري (QAR)",
  JOD: "الدينار الأردني (JOD)",
  CNY: "اليوان الصيني (CNY)",
};

function AccountPage() {
  const [displayCurrency, setDisplayCurrency] = useState<CustomerDisplayCurrency | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([getAccount(), getMyDisplayCurrencyPreference()])
      .then(([account, preference]) => {
        if (!active) return;
        if (!account.user) {
          window.location.replace("/login");
          return;
        }
        if (account.user.role === "merchant") {
          window.location.replace("/dashboard");
          return;
        }
        if (account.user.role !== "customer") {
          window.location.replace("/");
          return;
        }
        if (!preference.ok) {
          setMessage(preference.message);
          return;
        }
        setEmail(account.user.email);
        setDisplayCurrency(preference.displayCurrency as CustomerDisplayCurrency | null);
        setLoaded(true);
      })
      .catch(() => {
        if (active) setMessage("تعذر تحميل إعدادات الحساب. حاول مرة أخرى.");
      });
    return () => { active = false; };
  }, []);

  async function savePreference() {
    setBusy(true);
    setMessage("");
    try {
      const result = await setMyDisplayCurrencyPreference({ data: { displayCurrency } });
      setMessage(result.ok ? "تم حفظ تفضيل العرض. سيظل سعر التاجر هو السعر الأساسي." : result.message);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر حفظ التفضيل.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    try { await logoutAccount(); } finally { window.location.assign("/"); }
  }

  return (
    <main className="sw-page sw-auth-page" dir="rtl">
      <header className="sw-nav">
        <a className="sw-brand" href="/">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <a className="sw-nav-cta" href="/">العودة للمتجر ↗</a>
      </header>
      <section className="sw-auth-layout">
        <div className="sw-auth-story">
          <p className="sw-overline">CUSTOMER ACCOUNT</p>
          <h1>إعدادات<br /><em>العرض.</em></h1>
          <p>تحكم في العملة التي تفضّل رؤية المقابل الاسترشادي بها، مع بقاء سعر التاجر الأصلي هو السعر المعتمد دائمًا.</p>
          <div className="sw-auth-points">
            <span>◇ سعر التاجر لا يتغير</span>
            <span>◇ لا تغيير في عملة الطلب أو العمولة</span>
            <span>◇ لا تحويل أو تحصيل مالي بسبب هذا الاختيار</span>
          </div>
        </div>
        <section className="sw-auth-card">
          <div className="sw-console-top">
            <div><span className="sw-console-live" /> إعدادات العميل</div>
            <span>{email || "حساب العميل"}</span>
          </div>
          {!loaded ? (
            <p className="sw-form-foot">{message || "جارٍ تحميل إعدادات الحساب..."}</p>
          ) : (
            <div className="sw-form">
              <label htmlFor="display-currency">عملة العرض المفضلة</label>
              <select
                id="display-currency"
                value={displayCurrency ?? ""}
                disabled={busy}
                onChange={(event) => setDisplayCurrency(
                  event.target.value === "" ? null : event.target.value as CustomerDisplayCurrency,
                )}
              >
                <option value="">اعرض سعر التاجر فقط — دون عملة إضافية</option>
                {CUSTOMER_DISPLAY_CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>{CURRENCY_LABELS[code]}</option>
                ))}
              </select>
              <p className="sw-form-foot">
                اختيار العملة يحفظ تفضيل العرض فقط. لن يظهر سعر محوّل حتى اعتماد مصدر الأسعار وحقوق استخدامه؛ عند غياب سعر موثوق سيظل سعر التاجر الأصلي ظاهرًا وحده.
              </p>
              <button className="sw-button sw-button-gold sw-submit" type="button" disabled={busy} onClick={() => void savePreference()}>
                {busy ? "جارٍ الحفظ..." : "حفظ تفضيل العرض"} <span>↗</span>
              </button>
              <button className="sw-button sw-submit" type="button" disabled={busy} onClick={() => void logout()}>
                تسجيل الخروج
              </button>
              {message && <p className="sw-form-foot" role="status">{message}</p>}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
