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

const CURRENCY_LABELS: Record<CustomerDisplayCurrency, { ar: string; en: string }> = {
  EGP: { ar: "الجنيه المصري (EGP)", en: "Egyptian pound (EGP)" },
  USD: { ar: "الدولار الأمريكي (USD)", en: "US dollar (USD)" },
  EUR: { ar: "اليورو (EUR)", en: "Euro (EUR)" },
  GBP: { ar: "الجنيه الإسترليني (GBP)", en: "Pound sterling (GBP)" },
  CAD: { ar: "الدولار الكندي (CAD)", en: "Canadian dollar (CAD)" },
  DKK: { ar: "الكرونة الدنماركية (DKK)", en: "Danish krone (DKK)" },
  NOK: { ar: "الكرونة النرويجية (NOK)", en: "Norwegian krone (NOK)" },
  SEK: { ar: "الكرونة السويدية (SEK)", en: "Swedish krona (SEK)" },
  CHF: { ar: "الفرنك السويسري (CHF)", en: "Swiss franc (CHF)" },
  JPY: { ar: "الين الياباني (JPY)", en: "Japanese yen (JPY)" },
  SAR: { ar: "الريال السعودي (SAR)", en: "Saudi riyal (SAR)" },
  KWD: { ar: "الدينار الكويتي (KWD)", en: "Kuwaiti dinar (KWD)" },
  AED: { ar: "الدرهم الإماراتي (AED)", en: "UAE dirham (AED)" },
  AUD: { ar: "الدولار الأسترالي (AUD)", en: "Australian dollar (AUD)" },
  BHD: { ar: "الدينار البحريني (BHD)", en: "Bahraini dinar (BHD)" },
  OMR: { ar: "الريال العُماني (OMR)", en: "Omani rial (OMR)" },
  QAR: { ar: "الريال القطري (QAR)", en: "Qatari riyal (QAR)" },
  JOD: { ar: "الدينار الأردني (JOD)", en: "Jordanian dinar (JOD)" },
  CNY: { ar: "اليوان الصيني (CNY)", en: "Chinese yuan (CNY)" },
};

function AccountPage() {
  const [language, setLanguage] = useState<"ar" | "en">("ar");
  const [displayCurrency, setDisplayCurrency] = useState<CustomerDisplayCurrency | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const isArabic = language === "ar";
  const direction = isArabic ? "rtl" : "ltr";
  const t = (arabic: string, english: string) => isArabic ? arabic : english;

  useEffect(() => {
    const savedLanguage = window.localStorage.getItem("swenetr-language");
    if (savedLanguage !== null) {
      setLanguage(savedLanguage === "ar" ? "ar" : "en");
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = direction;
  }, [language, direction]);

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
        if (active) {
          const savedLanguage = window.localStorage.getItem("swenetr-language");
          setMessage(savedLanguage === null || savedLanguage === "ar"
            ? "تعذر تحميل إعدادات الحساب. حاول مرة أخرى."
            : "Could not load account settings. Please try again.");
        }
      });
    return () => { active = false; };
  }, []);

  async function savePreference() {
    setBusy(true);
    setMessage("");
    try {
      const result = await setMyDisplayCurrencyPreference({ data: { displayCurrency } });
      setMessage(result.ok
        ? t("تم حفظ تفضيل العرض. سيظل سعر التاجر هو السعر الأساسي.", "Display preference saved. The merchant-listed price remains the primary price.")
        : result.message);
    } catch (error) {
      setMessage(error instanceof Error
        ? error.message
        : t("تعذر حفظ التفضيل.", "Could not save the preference."));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    try { await logoutAccount(); } finally { window.location.assign("/"); }
  }

  return (
    <main className="sw-page sw-auth-page" dir={direction}>
      <header className="sw-nav" dir={direction}>
        <a className="sw-brand" href="/">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <nav>
          <a href="/agent-approvals">{t("مركز مراجعة الوكلاء", "Agent review center")}</a>
          <a className="sw-nav-cta" href="/">{t("العودة للمتجر ↗", "Back to store ↗")}</a>
        </nav>
      </header>
      <section className="sw-auth-layout">
        <div className="sw-auth-story">
          <p className="sw-overline">CUSTOMER ACCOUNT</p>
          <h1>{t("إعدادات", "Display")}<br /><em>{t("العرض.", "settings.")}</em></h1>
          <p>{t(
            "تحكم في العملة التي تفضّل رؤية المقابل الاسترشادي بها، مع بقاء سعر التاجر الأصلي هو السعر المعتمد دائمًا.",
            "Choose the currency for an indicative equivalent when a fresh CBE Sell-side quote is available; the original merchant-listed price remains authoritative.",
          )}</p>
          <div className="sw-auth-points">
            <span>{t("◇ سعر التاجر لا يتغير", "◇ Merchant price never changes")}</span>
            <span>{t("◇ لا تغيير في عملة الطلب أو العمولة", "◇ No change to order or commission currency")}</span>
            <span>{t("◇ لا تحويل أو تحصيل مالي بسبب هذا الاختيار", "◇ This preference triggers no conversion or collection")}</span>
          </div>
        </div>
        <section className="sw-auth-card">
          <div className="sw-console-top">
            <div><span className="sw-console-live" /> {t("إعدادات العميل", "Customer settings")}</div>
            <span>{email || t("حساب العميل", "Customer account")}</span>
          </div>
          {!loaded ? (
            <p className="sw-form-foot">{message || t("جارٍ تحميل إعدادات الحساب...", "Loading account settings...")}</p>
          ) : (
            <div className="sw-form">
              <label htmlFor="display-currency">{t("عملة العرض المفضلة", "Preferred display currency")}</label>
              <select
                id="display-currency"
                value={displayCurrency ?? ""}
                disabled={busy}
                onChange={(event) => setDisplayCurrency(
                  event.target.value === "" ? null : event.target.value as CustomerDisplayCurrency,
                )}
              >
                <option value="">{t("اعرض سعر التاجر فقط — دون عملة إضافية", "Show merchant price only — no secondary currency")}</option>
                {CUSTOMER_DISPLAY_CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>{CURRENCY_LABELS[code][language]}</option>
                ))}
              </select>
              <p className="sw-form-foot">
                {t(
                  "اختيار العملة يحدد عملة المقابل الاسترشادي فقط. عند توافر رصد حديث من CBE سيظهر المقابل وفق سعر البيع؛ وإذا تعذر التحقق فسيظل سعر التاجر الأصلي ظاهرًا وحده.",
                  "This selects only the currency of the indicative equivalent. When a fresh CBE observation is available, the Sell-side equivalent may appear; otherwise only the original merchant price is shown.",
                )}
              </p>
              <button className="sw-button sw-button-gold sw-submit" type="button" disabled={busy} onClick={() => void savePreference()}>
                {busy ? t("جارٍ الحفظ...", "Saving...") : t("حفظ تفضيل العرض", "Save display preference")} <span>↗</span>
              </button>
              <button className="sw-button sw-submit" type="button" disabled={busy} onClick={() => void logout()}>
                {t("تسجيل الخروج", "Sign out")}
              </button>
              {message && <p className="sw-form-foot" role="status">{message}</p>}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
