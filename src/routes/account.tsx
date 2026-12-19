import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { getAccount, logoutAccount } from "@/lib/api/identity.functions";
import { getMyDisplayCurrencyPreference, setMyDisplayCurrencyPreference } from "@/lib/api/fx-display.functions";
import { getMyOrders, getMyOrderDetails } from "@/lib/api/customer-orders.functions";
import { requestGuestOrderClaim, verifyGuestOrderClaim } from "@/lib/api/guest-order-claim.functions";
import { partiallyCancelOrder } from "@/lib/api/order-partial-cancellation.functions";
import { getMyTahawyAggregationLedgerStatus } from "@/lib/api/tahawy.functions";
import { TahawyPendingCommissionPanel } from "@/components/custom-ui/tahawy-pending-commission-panel";
import { formatMerchantListedPrice, formatTahawyCurrencyAmount } from "@/lib/commerce/format-merchant-listed-price";
import { CUSTOMER_DISPLAY_CURRENCY_CODES, type CustomerDisplayCurrency } from "@/lib/commerce/customer-display-currency";

export const Route = createFileRoute("/account")({ component: AccountPage });

function getStoredAccountLanguage(): "ar" | "en" {
  if (typeof window === "undefined") return "ar";
  return window.localStorage.getItem("swenetr-language") === "en" ? "en" : "ar";
}

function subscribeToAccountLanguage(): () => void {
  return () => undefined;
}

type TahawyStatus = Awaited<ReturnType<typeof getMyTahawyAggregationLedgerStatus>>;
type TahawyStatusState = TahawyStatus;

type CustomerOrder = {
  id: string;
  product_id: string;
  product_title: string;
  quantity: number;
  cancelled_quantity: number;
  remaining_quantity: number;
  remaining_total_minor: number;
  remaining_total_commission_minor: number | null;
  remaining_buyer_commission_minor: number | null;
  remaining_buyer_payable_total_minor: number | null;
  unit_price_minor: number;
  total_minor: string;
  currency: string;
  status: "pending" | "accepted" | "fulfilled" | "cancelled";
  created_at: string;
  commission_snapshot_required: number | null;
  buyer_commission_minor: number | null;
  buyer_payable_total_minor: number | null;
  commission_policy_version: string | null;
  commission_payer_tahawy_rule_version: string | null;
  currency_minor_unit_precision: number;
  remaining_total_commission_tahawy: string | null;
  remaining_buyer_commission_tahawy: string | null;
  remaining_seller_commission_tahawy: string | null;
  remaining_buyer_payable_total_tahawy: string | null;
  remaining_seller_net_tahawy: string | null;
};

type CustomerOrderEvent = {
  event_type: "created" | "accepted" | "fulfilled" | "cancelled" | "partially_cancelled";
  created_at: string;
};

type CustomerOrderDetail = {
  order: CustomerOrder;
  events: CustomerOrderEvent[];
};

function orderEventLabel(event: CustomerOrderEvent["event_type"], language: "ar" | "en") {
  const labels = {
    created: { ar: "تم تسجيل الطلب", en: "Order placed" },
    accepted: { ar: "قبِل التاجر الطلب", en: "Accepted by merchant" },
    fulfilled: { ar: "تم إتمام الطلب", en: "Order fulfilled" },
    cancelled: { ar: "تم إلغاء الطلب", en: "Order cancelled" },
    partially_cancelled: { ar: "تم إلغاء جزء من الكمية تلقائيًا", en: "Partial quantity cancelled automatically" },
  };
  return labels[event][language];
}

function orderStatusLabel(status: CustomerOrder["status"], language: "ar" | "en") {
  const labels = {
    pending: { ar: "قيد انتظار التاجر", en: "Awaiting merchant" },
    accepted: { ar: "تم قبول الطلب", en: "Accepted" },
    fulfilled: { ar: "تم إتمام الطلب", en: "Fulfilled" },
    cancelled: { ar: "ملغي", en: "Cancelled" },
  };
  return labels[status][language];
}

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
  const language = useSyncExternalStore<"ar" | "en">(subscribeToAccountLanguage, getStoredAccountLanguage, () => "ar");
  const [displayCurrency, setDisplayCurrency] = useState<CustomerDisplayCurrency | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [guestClaimOrderId, setGuestClaimOrderId] = useState("");
  const [guestClaimContactType, setGuestClaimContactType] = useState<"email" | "phone">("phone");
  const [guestClaimRequestToken, setGuestClaimRequestToken] = useState("");
  const [guestClaimCode, setGuestClaimCode] = useState("");
  const [guestClaimBusy, setGuestClaimBusy] = useState(false);
  const [guestClaimMessage, setGuestClaimMessage] = useState("");
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [tahawyStatus, setTahawyStatus] = useState<TahawyStatusState | null>(null);
  const [tahawyLoading, setTahawyLoading] = useState(true);
  const [ordersMessage, setOrdersMessage] = useState("");
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [orderDetails, setOrderDetails] = useState<Record<string, CustomerOrderDetail>>({});
  const [detailsLoadingId, setDetailsLoadingId] = useState<string | null>(null);
  const [detailsMessage, setDetailsMessage] = useState("");
  const [partialCancelQuantity, setPartialCancelQuantity] = useState<Record<string,string>>({});
  const [partialCancelReason, setPartialCancelReason] = useState<Record<string,string>>({});
  const [partialCancelBusyId, setPartialCancelBusyId] = useState<string | null>(null);
  const [partialCancelIdempotencyKey, setPartialCancelIdempotencyKey] = useState<Record<string,string>>({});
  const isArabic = language === "ar";
  const direction = isArabic ? "rtl" : "ltr";
  const t = (arabic: string, english: string) => isArabic ? arabic : english;

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = direction;
  }, [language, direction]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      getAccount(),
      getMyDisplayCurrencyPreference(),
      getMyOrders().catch(() => ({ ok: false as const, message: "تعذر تحميل سجل الطلبات. حاول مرة أخرى.", orders: [] as CustomerOrder[] })),
      getMyTahawyAggregationLedgerStatus().catch(() => null), 
    ])
      .then(([account, preference, history, tahawy]) => {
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
        setEmail(account.user.email);
        if (preference.ok) {
          setDisplayCurrency(preference.displayCurrency as CustomerDisplayCurrency | null);
        } else {
          setMessage(preference.message);
        }
        if (history.ok) {
          setOrders(history.orders);
        } else {
          setOrdersMessage(history.message);
        }
        setTahawyStatus(tahawy);
        setTahawyLoading(false);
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

  async function toggleOrderDetails(orderId: string) {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null);
      setDetailsMessage("");
      return;
    }
    setExpandedOrderId(orderId);
    setDetailsMessage("");
    if (orderDetails[orderId]) return;
    setDetailsLoadingId(orderId);
    try {
      const result = await getMyOrderDetails({ data: { orderId } });
      if (!result.ok) {
        setDetailsMessage(result.message);
        return;
      }
      setOrderDetails((current) => ({
        ...current,
        [orderId]: { order: result.order, events: result.events },
      }));
    } catch {
      setDetailsMessage(t("تعذر تحميل تفاصيل الطلب. حاول مرة أخرى.", "Could not load order details. Please try again."));
    } finally {
      setDetailsLoadingId(null);
    }
  }

  async function submitPartialCancellation(orderId: string) {
    const detail = orderDetails[orderId]?.order;
    const quantity = Number(partialCancelQuantity[orderId] ?? "1");
    const reason = (partialCancelReason[orderId] ?? t("طلب العميل", "Customer request")).trim();
    if (!detail || !Number.isSafeInteger(quantity) || quantity < 1 || quantity >= detail.remaining_quantity) {
      setDetailsMessage(t("حدد كمية أقل من الكمية المتبقية حتى يظل الطلب مفتوحًا.", "Choose a quantity below the remaining amount so the order stays open."));
      return;
    }
    const idempotencyKey = partialCancelIdempotencyKey[orderId] ?? crypto.randomUUID();
    setPartialCancelIdempotencyKey(current => ({ ...current, [orderId]: idempotencyKey }));
    setPartialCancelBusyId(orderId);
    setDetailsMessage("");
    try {
      const result = await partiallyCancelOrder({
        data: { orderId, quantity, reason, idempotencyKey },
      });
      if (!result.ok) {
        setDetailsMessage(result.message);
        return;
      }
      const [history, refreshed] = await Promise.all([
        getMyOrders(),
        getMyOrderDetails({ data: { orderId } }),
      ]);
      if (history.ok) setOrders(history.orders);
      if (!refreshed.ok) {
        // The mutation may already be committed. Retain its key until the
        // authoritative order-detail readback confirms the new remaining quantity.
        setDetailsMessage(t(
          "تم إرسال الإلغاء، لكن تعذر تأكيد تحديث تفاصيل الطلب. أعد المحاولة بنفس البيانات لتأكيد النتيجة دون تكرارها.",
          "The cancellation was submitted, but the updated order details could not be confirmed. Retry with the same inputs to reconcile it without duplicating the operation.",
        ));
        return;
      }
      setOrderDetails(current => ({ ...current, [orderId]: { order: refreshed.order, events: refreshed.events } }));
      setPartialCancelQuantity(current => ({ ...current, [orderId]: "1" }));
      setPartialCancelIdempotencyKey(current => { const next = { ...current }; delete next[orderId]; return next; });
      setDetailsMessage(t("تم تنفيذ الإلغاء الجزئي تلقائيًا. لم يحتج إلى موافقة التاجر.", "Partial cancellation was executed automatically without merchant approval."));
    } catch {
      setDetailsMessage(t("تعذر تأكيد النتيجة. أعد المحاولة بنفس الكمية والسبب حتى لا يتكرر الإلغاء.", "Could not confirm the cancellation result. Refresh order details before retrying."));
    } finally {
      setPartialCancelBusyId(null);
    }
  }

  async function requestGuestClaim() {
    const orderId = guestClaimOrderId.trim();
    if (!orderId) {
      setGuestClaimMessage(t("أدخل رقم الطلب أولًا.", "Enter the order ID first."));
      return;
    }
    setGuestClaimBusy(true);
    setGuestClaimMessage("");
    setGuestClaimCode("");
    try {
      const result = await requestGuestOrderClaim({ data: { orderId, contactType: guestClaimContactType } });
      if (result.ok) {
        setGuestClaimRequestToken(result.requestToken ?? "");
        setGuestClaimMessage(t(result.messageAr, result.messageEn));
      } else {
        setGuestClaimMessage(t(result.messageAr, result.messageEn));
      }
    } catch {
      setGuestClaimMessage(t("تعذر استلام طلب التحقق. حاول لاحقًا.", "Could not submit the verification request. Try again later."));
    } finally {
      setGuestClaimBusy(false);
    }
  }

  async function verifyGuestClaim() {
    if (!guestClaimOrderId.trim() || !guestClaimRequestToken || !/^[0-9]{8}$/.test(guestClaimCode)) {
      setGuestClaimMessage(t("أدخل رمز التحقق المكوّن من 8 أرقام.", "Enter the eight-digit verification code."));
      return;
    }
    setGuestClaimBusy(true);
    setGuestClaimMessage("");
    try {
      const result = await verifyGuestOrderClaim({
        data: { orderId: guestClaimOrderId.trim(), requestToken: guestClaimRequestToken, code: guestClaimCode },
      });
      setGuestClaimMessage(t(result.messageAr, result.messageEn));
      if (result.ok) {
        setGuestClaimRequestToken("");
        setGuestClaimCode("");
        try {
          const history = await getMyOrders();
          if (history.ok) setOrders(history.orders);
          else setOrdersMessage(history.message);
        } catch {
          setOrdersMessage(t("تم الربط، لكن تعذر تحديث سجل الطلبات الآن.", "The order was linked, but order history could not be refreshed."));
        }
      }
    } catch {
      setGuestClaimMessage(t("تعذر إتمام ربط الطلب. تحقق من الرمز أو اطلب رمزًا جديدًا.", "Could not link the order. Check the code or request a new one."));
    } finally {
      setGuestClaimBusy(false);
    }
  }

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
        <section className="sw-auth-card" aria-labelledby="customer-order-history-title">
          <div className="sw-console-top">
            <div><span className="sw-console-live" /> {t("سجل الطلبات", "Order history")}</div>
            <span>{orders.length} / 50</span>
          </div>
          <h2 id="customer-order-history-title">{t("طلباتك", "Your orders")}</h2>
          <div className="sw-form" aria-labelledby="guest-order-claim-title">
            <h3 id="guest-order-claim-title">{t("ربط طلب سابق كضيف", "Link a previous guest order")}</h3>
            <p className="sw-form-foot">{t(
              "يمكن ربط الطلب بحسابك بعد إثبات ملكية رقم الهاتف أو البريد المسجل عند إنشاء الطلب. لا تستخدم بريد الحساب وحده كدليل.",
              "A guest order can be linked after proving ownership of the phone number or email recorded at checkout. Your account email alone is not proof.",
            )}</p>
            <label htmlFor="guest-claim-order-id">{t("رقم الطلب", "Order ID")}</label>
            <input id="guest-claim-order-id" value={guestClaimOrderId} maxLength={120}
              onChange={event => { setGuestClaimOrderId(event.target.value); setGuestClaimRequestToken(""); setGuestClaimCode(""); }}
              autoComplete="off" />
            <label htmlFor="guest-claim-contact-type">{t("وسيلة الاتصال المسجلة في الطلب", "Contact method recorded on the order")}</label>
            <select id="guest-claim-contact-type" value={guestClaimContactType}
              onChange={event => { setGuestClaimContactType(event.target.value as "email" | "phone"); setGuestClaimRequestToken(""); setGuestClaimCode(""); }}>
              <option value="phone">{t("رقم الهاتف", "Phone number")}</option>
              <option value="email">{t("البريد الإلكتروني", "Email address")}</option>
            </select>
            <button className="sw-button sw-submit" type="button" disabled={guestClaimBusy || !loaded || Boolean(guestClaimRequestToken)}
              onClick={() => void requestGuestClaim()}>
              {guestClaimBusy ? t("جارٍ إرسال الطلب...", "Submitting...") : t("طلب رمز تحقق", "Request verification code")}
            </button>
            {guestClaimRequestToken && (
              <>
                <label htmlFor="guest-claim-code">{t("رمز التحقق (8 أرقام)", "Verification code (8 digits)")}</label>
                <input id="guest-claim-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8}
                  value={guestClaimCode} onChange={event => setGuestClaimCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 8))} />
                <button className="sw-button sw-button-gold sw-submit" type="button" disabled={guestClaimBusy || guestClaimCode.length !== 8}
                  onClick={() => void verifyGuestClaim()}>
                  {guestClaimBusy ? t("جارٍ التحقق...", "Verifying...") : t("تحقق واربط الطلب", "Verify and link order")}
                </button>
                <button className="sw-button sw-submit" type="button" disabled={guestClaimBusy}
                  onClick={() => { setGuestClaimRequestToken(""); setGuestClaimCode(""); setGuestClaimMessage(""); }}>
                  {t("إعادة بدء التحقق", "Start verification again")}
                </button>
              </>
            )}
            {guestClaimMessage && <p className="sw-form-foot" role="status">{guestClaimMessage}</p>}
            <p className="sw-form-foot">{t(
              "يعتمد إتمام العملية على تفعيل قناة إرسال آمنة. لا يتم ربط الطلب أو فتح التنفيذ قبل نجاح التحقق.",
              "Completion requires an active secure delivery channel. The order is not linked or eligible for fulfillment until verification succeeds.",
            )}</p>
          </div>
          {!loaded ? (
            <p className="sw-form-foot">{t("جارٍ تحميل الطلبات...", "Loading orders...")}</p>
          ) : ordersMessage ? (
            <p className="sw-form-foot" role="status">{ordersMessage}</p>
          ) : orders.length === 0 ? (
            <p className="sw-form-foot">{t("لا توجد طلبات مرتبطة بهذا الحساب حتى الآن. الطلبات السابقة كضيف لا تُنسب تلقائيًا إلى الحساب.", "No orders are linked to this account yet. Earlier guest orders are not automatically attributed to this account.")}</p>
          ) : (
            <div className="sw-form">
              {orders.map((order) => {
                const totalMinor = order.remaining_total_minor;
                const locale = language === "ar" ? "ar-EG" : "en-EG";
                const exactTahawyPayer = order.commission_payer_tahawy_rule_version === "commission-payer-v3-equal-125bp-tahawy";
                const totalLabel = Number.isSafeInteger(totalMinor) && totalMinor > 0
                  ? formatMerchantListedPrice(totalMinor, order.currency, locale, order.currency_minor_unit_precision)
                  : t("الإجمالي غير متاح", "Total unavailable");
                const commissionLabel = exactTahawyPayer
                  ? order.remaining_buyer_commission_tahawy !== null
                    ? formatTahawyCurrencyAmount(order.remaining_buyer_commission_tahawy, order.currency, locale, order.currency_minor_unit_precision)
                    : null
                  : order.commission_snapshot_required === 1
                    && Number.isSafeInteger(order.buyer_commission_minor)
                    && (order.buyer_commission_minor ?? 0) >= 0
                    ? formatMerchantListedPrice(order.remaining_buyer_commission_minor ?? 0, order.currency, locale, order.currency_minor_unit_precision)
                    : null;
                const buyerPayableLabel = exactTahawyPayer
                  ? order.remaining_buyer_payable_total_tahawy !== null
                    ? formatTahawyCurrencyAmount(order.remaining_buyer_payable_total_tahawy, order.currency, locale, order.currency_minor_unit_precision)
                    : null
                  : order.commission_snapshot_required === 1
                    && Number.isSafeInteger(order.buyer_payable_total_minor)
                    && (order.buyer_payable_total_minor ?? 0) > 0
                    ? formatMerchantListedPrice(order.remaining_buyer_payable_total_minor ?? 0, order.currency, locale, order.currency_minor_unit_precision)
                    : null;
                return (
                  <article key={order.id} className="sw-order-history-item">
                    <div className="sw-console-top">
                      <strong>{order.product_title}</strong>
                      <span>{orderStatusLabel(order.status, language)}</span>
                    </div>
                    <p className="sw-form-foot">{t("رقم الطلب", "Order")}: {order.id}</p>
                    <p className="sw-form-foot">{t("التاريخ", "Date")}: {new Date(order.created_at).toLocaleString(language === "ar" ? "ar-EG" : "en-EG")}</p>
                    <p className="sw-form-foot">{t("الكمية الأصلية", "Original quantity")}: {order.quantity} · {t("المتبقي", "Remaining")}: {order.remaining_quantity}</p>
                    <button className="sw-button sw-submit sw-order-detail-toggle" type="button" onClick={() => void toggleOrderDetails(order.id)} aria-expanded={expandedOrderId === order.id}>
                      {detailsLoadingId === order.id
                        ? t("جارٍ تحميل التفاصيل...", "Loading details...")
                        : expandedOrderId === order.id
                          ? t("إخفاء التفاصيل", "Hide details")
                          : t("عرض تفاصيل الطلب", "View order details")}
                    </button>
                    {expandedOrderId === order.id && (
                      <div className="sw-order-detail-panel">
                        {detailsMessage && <p className="sw-form-foot" role="status">{detailsMessage}</p>}
                        {detailsLoadingId === order.id && <p className="sw-form-foot">{t("جارٍ تحميل سجل الطلب...", "Loading order timeline...")}</p>}
                        {orderDetails[order.id] && (
                          <>
                            <p className="sw-form-foot">{t("سعر الوحدة عند إنشاء الطلب", "Unit price at order creation")}: {formatMerchantListedPrice(orderDetails[order.id].order.unit_price_minor, orderDetails[order.id].order.currency, language === "ar" ? "ar-EG" : "en-EG", orderDetails[order.id].order.currency_minor_unit_precision)}</p>
                            <h3>{t("التسلسل الزمني", "Order timeline")}</h3>
                            {orderDetails[order.id].events.length === 0
                              ? <p className="sw-form-foot">{t("لا تتوفر أحداث حالة مسجلة للعرض.", "No customer-visible lifecycle events are available.")}</p>
                              : <ol className="sw-order-timeline">
                                  {orderDetails[order.id].events.map((event, index) => (
                                    <li key={event.event_type + ":" + event.created_at + ":" + index}>
                                      <strong>{orderEventLabel(event.event_type, language)}</strong>
                                      <span>{new Date(event.created_at).toLocaleString(language === "ar" ? "ar-EG" : "en-EG")}</span>
                                    </li>
                                  ))}
                                </ol>}
                            {(orderDetails[order.id].order.status === "pending" || orderDetails[order.id].order.status === "accepted") && orderDetails[order.id].order.remaining_quantity > 1 && (
                              <div className="sw-form">
                                <p className="sw-form-foot">{t("يمكنك إلغاء جزء من الكمية تلقائيًا قبل بدء التنفيذ، دون انتظار موافقة التاجر. يجب أن تبقى قطعة واحدة على الأقل.", "You can automatically cancel part of the quantity before fulfillment, without merchant approval. At least one item must remain.")}</p>
                                <label>{t("الكمية المراد إلغاؤها", "Quantity to cancel")}</label>
                                <input type="number" min={1} max={orderDetails[order.id].order.remaining_quantity - 1} step={1}
                                  value={partialCancelQuantity[order.id] ?? "1"}
                                  onChange={event => setPartialCancelQuantity(current => ({ ...current, [order.id]: event.target.value }))} />
                                <label>{t("سبب الإلغاء", "Cancellation reason")}</label>
                                <input type="text" maxLength={500}
                                  value={partialCancelReason[order.id] ?? t("طلب العميل", "Customer request")}
                                  onChange={event => setPartialCancelReason(current => ({ ...current, [order.id]: event.target.value }))} />
                                <button className="sw-button sw-submit" type="button" disabled={partialCancelBusyId === order.id}
                                  onClick={() => void submitPartialCancellation(order.id)}>
                                  {partialCancelBusyId === order.id ? t("جارٍ التنفيذ...", "Executing...") : t("تنفيذ الإلغاء الجزئي تلقائيًا", "Execute partial cancellation automatically")}
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    <p className="sw-form-foot">{t("إجمالي سعر التاجر للكمية المتبقية", "Merchant-listed total for remaining quantity")}: {totalLabel}</p>
                    {commissionLabel !== null && (
                      <p className="sw-form-foot">{exactTahawyPayer
                          ? t("عمولة المشتري الدقيقة 1.25% بوحدات TAHAWY", "Exact buyer commission 1.25% in TAHAWY units")
                          : order.commission_policy_version === "commission-policy-v5-ordinary-250bp-shared-payers"
                          ? t("عمولة المشتري 1.25% المسجلة", "Recorded buyer commission 1.25%")
                          : order.commission_policy_version === "commission-policy-v4-ordinary-250bp-buyer-pays"
                            ? t("عمولة المشتري 2.5% المسجلة وفق السياسة التاريخية", "Recorded historical buyer commission 2.5%")
                            : t("عمولة المشتري المسجلة", "Recorded buyer commission")}: {commissionLabel}</p>
                    )}
                    {buyerPayableLabel !== null && (
                      <p className="sw-form-foot">{exactTahawyPayer ? t("إجمالي المشتري الدقيق للكمية المتبقية", "Exact buyer payable total for remaining quantity") : t("إجمالي المشتري للكمية المتبقية", "Buyer payable total for remaining quantity")}: {buyerPayableLabel}</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
        <TahawyPendingCommissionPanel status={tahawyStatus} loading={tahawyLoading} language={language} />
      </section>
    </main>
  );
}
