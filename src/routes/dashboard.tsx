import { createFileRoute } from "@tanstack/react-router";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { logoutAccount } from "@/lib/api/identity.functions";
import { formatMerchantListedPrice, formatTahawyCurrencyAmount } from "@/lib/commerce/format-merchant-listed-price";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createProduct, deleteMerchantProduct, listApprovedCurrencyDefinitions, updateMerchantProductPrice } from "@/lib/api/product.functions";
import { createStockoutReferral, listMyStockoutReferrals, listStockoutReferralCandidates } from "@/lib/api/route.functions";
import { restockMerchantProduct } from "@/lib/api/inventory.functions";
import { getMerchantDashboard } from "@/lib/api/merchant-dashboard.functions";
import { listMyNotifications, markMyNotificationRead } from "@/lib/api/notification.functions";
import { updateOrderStatus } from "@/lib/api/order-fulfillment.functions";
import { partiallyCancelOrder } from "@/lib/api/order-partial-cancellation.functions";
import { getMyTahawyAggregationLedgerStatus } from "@/lib/api/tahawy.functions";
import { TahawyPendingCommissionPanel } from "@/components/custom-ui/tahawy-pending-commission-panel";
export const Route = createFileRoute("/dashboard")({ component: DashboardPage });
function listedPriceMinor(priceMinor: number): number {
  // Display the merchant's recorded price without adding SWENETR commission.
  return priceMinor;
}
function money(minor: number, currency: string, precision?: number | null) {
  return formatMerchantListedPrice(minor, currency, "ar-EG", precision ?? undefined);
}
function orderAmount(order: {
  total_minor: string;
  remaining_total_minor?: number;
  currency: string;
  currency_minor_unit_precision?: number | null;
  commission_snapshot_required?: number;
}) {
  if (order.currency_minor_unit_precision !== null && order.currency_minor_unit_precision !== undefined) {
    const minor = Number(order.remaining_total_minor ?? order.total_minor);
    if (Number.isSafeInteger(minor) && minor >= 0) return money(minor, order.currency, order.currency_minor_unit_precision);
  }
  return `${order.currency} ${order.total_minor} (وحدة صغرى؛ دقة غير موثقة)`;
}

function stockoutRouteStatusLabel(status: string) {
  if (status === "listing_hidden") return "تم إخفاء العرض بعد المحاولة الثالثة";
  if (status === "restock_notified") return "تم إرسال الإشعار";
  return "تم تسجيل الإحالة";
}
function DashboardPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getMerchantDashboard>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [tahawyStatus, setTahawyStatus] = useState<Awaited<ReturnType<typeof getMyTahawyAggregationLedgerStatus>> | null>(null);
  const [tahawyLoading, setTahawyLoading] = useState(true);
  const [candidateProducts, setCandidateProducts] = useState<Awaited<ReturnType<typeof listStockoutReferralCandidates>>["candidates"]>([]);
  const [notifications, setNotifications] = useState<Awaited<ReturnType<typeof listMyNotifications>>["notifications"]>([]);
  const [routeHistory, setRouteHistory] = useState<Awaited<ReturnType<typeof listMyStockoutReferrals>>["routes"]>([]);
  const [currencyOptions, setCurrencyOptions] = useState<Awaited<ReturnType<typeof listApprovedCurrencyDefinitions>>["currencies"]>([]);
  const [selectedCurrency, setSelectedCurrency] = useState("EGP");
  const [editingProductId, setEditingProductId] = useState("");
  const [restockQuantities, setRestockQuantities] = useState<Record<string, string>>({});
  const [restockIdempotencyKeys, setRestockIdempotencyKeys] = useState<Record<string, string>>({});
  const [repriceValue, setRepriceValue] = useState("");
  const [repriceCurrency, setRepriceCurrency] = useState("");
  const [routeOriginId, setRouteOriginId] = useState("");
  const [routeReceiverId, setRouteReceiverId] = useState("");
  const [scenarioPrice, setScenarioPrice] = useState("500");
  const [scenarioCost, setScenarioCost] = useState("320");
  const [scenarioStock, setScenarioStock] = useState("12");
  const [scenarioDemand, setScenarioDemand] = useState("20");
  const [categoryMain, setCategoryMain] = useState<string>(PRODUCT_CATEGORIES[0].name);
  const [categorySub, setCategorySub] = useState<string>(PRODUCT_CATEGORIES[0].subs[0]);
  const [customCategory, setCustomCategory] = useState(false);
  const [partialCancelQuantity, setPartialCancelQuantity] = useState<Record<string,string>>({});
  const [partialCancelReason, setPartialCancelReason] = useState<Record<string,string>>({});
  const [partialCancelIdempotencyKey, setPartialCancelIdempotencyKey] = useState<Record<string,string>>({});
  const hasLoadedData = useRef(false);
  const refresh = useCallback(async function refreshDashboard(): Promise<boolean> {
    try {
      const d = await getMerchantDashboard();
      hasLoadedData.current = true;
      if (d.readError) {
        setData(null);
        setTahawyStatus(null);
        setTahawyLoading(false);
        setLoadError(true);
        setMessage("تعذر تأكيد قراءة بيانات لوحة التاجر؛ أوقفنا عرض النتائج بدل إظهار أرقام ناقصة.");
        return false;
      }
      setData(d);
      setLoadError(false);
      try {
        const tahawy = await getMyTahawyAggregationLedgerStatus();
        setTahawyStatus(tahawy);
      } catch {
        setTahawyStatus(null);
      } finally {
        setTahawyLoading(false);
      }
      try {
        const currencyResult = await listApprovedCurrencyDefinitions();
        if (currencyResult.readError) {
          setCurrencyOptions([]);
          setMessage("تعذر تأكيد قراءة سجل العملات المعتمدة؛ أوقفنا اختيار عملة جديدة بدل استخدام قائمة ناقصة.");
        } else {
          setCurrencyOptions(currencyResult.currencies);
        }
        setSelectedCurrency((current) => currencyResult.currencies.some((item) => item.currency_code === current)
          ? current
          : currencyResult.currencies[0]?.currency_code ?? "EGP");
      } catch {
        setCurrencyOptions([]);
      }
      try {
        const inbox = await listMyNotifications();
        if (inbox.readError) {
          setNotifications([]);
          setMessage("تعذر تأكيد قراءة الإشعارات؛ أوقفنا عرض قائمة ناقصة.");
        } else {
          setNotifications(inbox.notifications);
        }
      } catch {
        setNotifications([]);
      }
      try {
        const history = await listMyStockoutReferrals();
        if (history.readError) {
          setRouteHistory([]);
          setMessage("تعذر تأكيد قراءة سجل إحالات نفاد المخزون؛ أوقفنا عرض سجل ناقص.");
        } else {
          setRouteHistory(history.routes);
        }
      } catch {
        setRouteHistory([]);
      }
      if (!d.user) {
        window.location.replace("/login");
        return false;
      }
      if (d.user.role !== "merchant") {
        window.location.replace("/");
        return false;
      }
      return true;
    } catch {
      if (!hasLoadedData.current) setLoadError(true);
      setMessage("تعذر الاتصال ببيانات مساحة العمل. لم نعرض لوحة فارغة على أنها بيانات حسابك.");
      return false;
    } finally {
      setInitialLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function restockProduct(productId: string) {
    const quantity = Number(restockQuantities[productId] ?? "1");
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000) {
      setMessage("أدخل كمية صحيحة بين 1 و1,000,000.");
      return;
    }
    const idempotencyKey = restockIdempotencyKeys[productId] ?? crypto.randomUUID();
    if (!restockIdempotencyKeys[productId]) {
      setRestockIdempotencyKeys((current) => ({ ...current, [productId]: idempotencyKey }));
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await restockMerchantProduct({ data: { productId, quantity, idempotencyKey } });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setRestockIdempotencyKeys((current) => {
        const next = { ...current };
        delete next[productId];
        return next;
      });
      setRestockQuantities((current) => ({ ...current, [productId]: "1" }));
      setMessage(result.repeated
        ? "تم التحقق من إضافة المخزون السابقة دون تكرارها."
        : "تمت إضافة المخزون وتسجيل العملية وإغلاق حالة نفاد المخزون.");
      await refresh();
    } catch {
      // Keep the same key and quantity after an uncertain response so retry is idempotent.
      setMessage("تعذر تأكيد إضافة المخزون؛ أعد المحاولة بالكمية نفسها للتحقق دون تكرار العملية.");
    } finally {
      setBusy(false);
    }
  }

  async function repriceProduct(productId: string) {
    const definition = currencyOptions.find((item) => item.currency_code === repriceCurrency);
    const price = Number(repriceValue);
    const minimumPrice = definition ? 10 ** -definition.minor_unit_precision : 0;
    if (!definition || !Number.isFinite(price) || price < minimumPrice || price > 100000000) {
      setMessage("أدخل سعرًا جديدًا صالحًا وفق دقة العملة النشطة.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await updateMerchantProductPrice({
        data: { productId, price, currency: repriceCurrency },
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setEditingProductId("");
      setRepriceValue("");
      setMessage("تم حفظ السعر الجديد ولقطة العملة النشطة. الطلبات السابقة تحتفظ بلقطاتها كما هي.");
      await refresh();
    } catch {
      setMessage("تعذر تأكيد تحديث السعر؛ حدّث لوحة المنتجات قبل إعادة المحاولة.");
    } finally {
      setBusy(false);
    }
  }

  async function addProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    const f = new FormData(el);
    const price = Number(f.get("price") || 0);
    const stock = Number(f.get("stock") || 0);
    setMessage("");
    const selectedDefinition = currencyOptions.find((item) => item.currency_code === selectedCurrency);
    const minimumPrice = selectedDefinition ? 10 ** -selectedDefinition.minor_unit_precision : 0;
    if (!selectedDefinition || !Number.isFinite(price) || price < minimumPrice || price > 100000000) {
      setMessage("اختر عملة معتمدة وأدخل سعرًا يساوي وحدة صغرى واحدة على الأقل.");
      return;
    }
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) {
      setMessage("المخزون يجب أن يكون عددًا صحيحًا من صفر إلى 1,000,000.");
      return;
    }
    setBusy(true);
    try {
      const r = await createProduct({
        data: {
          title: String(f.get("title") || ""),
          description: String(f.get("description") || ""),
          category: customCategory ? ("أخرى / صنف جديد / " + String(f.get("customCategory") || "").trim()).slice(0, 120) : String(f.get("category") || ""),
          brand: String(f.get("brand") || "").trim(),
          model: String(f.get("model") || "").trim(),
          manufacturingYear: String(f.get("manufacturingYear") || "").trim(),
          variant: String(f.get("variant") || "").trim(),
          capacitySpec: String(f.get("capacitySpec") || "").trim(),
          memorySpec: String(f.get("memorySpec") || "").trim(),
          color: String(f.get("color") || "").trim(),
          condition: String(f.get("condition") || "other") as "new" | "used" | "refurbished" | "other",
          regionVersion: String(f.get("regionVersion") || "").trim(),
          barcode: String(f.get("barcode") || "").trim(),
          price,
          currency: selectedCurrency,
          stock,
        },
      });
      if (r.ok) {
        setMessage("تمت إضافة المنتج بنجاح.");
        el.reset();
        await refresh();
      } else setMessage(r.message);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "تعذر إضافة المنتج.");
    } finally {
      setBusy(false);
    }
  }
  async function removeProduct(id: string, title: string) {
    if (!window.confirm(`هل تريد حذف «${title}» من قائمة منتجات متجرك؟`)) return;
    setBusy(true);
    setMessage("");
    try {
      const r = await deleteMerchantProduct({ data: { productId: id } });
      setMessage(r.ok ? "تم حذف المنتج من متجرك وإخفاؤه من واجهة العرض." : r.message);
      if (r.ok) await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "تعذر حذف المنتج.");
    } finally {
      setBusy(false);
    }
  }
  async function status(id: string, status: "accepted" | "fulfilled" | "cancelled") {
    setBusy(true);
    try {
      const r = await updateOrderStatus({ data: { orderId: id, status } });
      setMessage(r.ok ? "تم تحديث حالة الطلب." : r.message);
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "تعذر تحديث الطلب.");
    } finally {
      setBusy(false);
    }
  }
  async function partiallyCancelMerchantOrder(orderId: string, remainingQuantity: number) {
    const quantity = Number(partialCancelQuantity[orderId] ?? "1");
    const reason = (partialCancelReason[orderId] ?? "تعذر توفير جزء من الكمية").trim();
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity >= remainingQuantity) {
      setMessage("حدد كمية أقل من الكمية المتبقية حتى يظل الطلب مفتوحًا.");
      return;
    }
    const idempotencyKey = partialCancelIdempotencyKey[orderId] ?? crypto.randomUUID();
    setPartialCancelIdempotencyKey(current => ({ ...current, [orderId]: idempotencyKey }));
    setBusy(true);
    setMessage("");
    try {
      const result = await partiallyCancelOrder({
        data: { orderId, quantity, reason, idempotencyKey },
      });
      setMessage(result.ok ? "تم تنفيذ الإلغاء الجزئي وإعادة الكمية المحددة إلى المخزون." : result.message);
      if (result.ok) {
        // Keep the committed idempotency key until the refreshed order state is
        // confirmed. If refresh fails, the user must retry the same operation,
        // not accidentally create a second partial cancellation with a new key.
        const refreshed = await refresh();
        if (!refreshed) {
          setMessage("تم إرسال الإلغاء، لكن تعذر تأكيد تحديث لوحة الطلبات. أعد المحاولة بنفس البيانات لتأكيد النتيجة دون تكرارها.");
          return;
        }
        setPartialCancelQuantity(current => ({ ...current, [orderId]: "1" }));
        setPartialCancelIdempotencyKey(current => { const next = { ...current }; delete next[orderId]; return next; });
      }
    } catch {
      setMessage("تعذر تأكيد النتيجة. أعد المحاولة بنفس الكمية والسبب حتى لا يتكرر الإلغاء.");
    } finally {
      setBusy(false);
    }
  }
  async function loadReferralCandidates(originalProductId: string) {
    setCandidateProducts([]);
    if (!originalProductId) return;
    try {
      const result = await listStockoutReferralCandidates({ data: { originalProductId } });
      if (result.readError) {
        setCandidateProducts([]);
        setMessage("تعذر تأكيد قراءة المنتجات المطابقة؛ أوقفنا عرض قائمة ناقصة ولم ننشئ إحالة.");
        return;
      }
      setCandidateProducts(result.candidates);
    } catch {
      setCandidateProducts([]);
      setMessage("تعذر تحميل التجار المطابقين. لم يتم إنشاء أي إحالة.");
    }
  }
  async function createReferral(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!routeOriginId || !routeReceiverId) {
      setMessage("اختر المنتج النافد والمنتج المطابق المتوفر أولًا.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await createStockoutReferral({
        data: {
          originalProductId: routeOriginId,
          receivingProductId: routeReceiverId,
          idempotencyKey: crypto.randomUUID(),
        },
      });
      setMessage(result.ok ? result.message ?? "تم تسجيل الإحالة." : result.message);
      if (result.ok) {
        setRouteOriginId("");
        setRouteReceiverId("");
        await refresh();
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "تعذر إنشاء إحالة نفاد المخزون.");
    } finally {
      setBusy(false);
    }
  }
  async function markNotificationRead(notificationId: string) {
    try {
      const result = await markMyNotificationRead({ data: { notificationId } });
      if (result.ok) {
        setNotifications((items) => items.map((item) =>
          item.id === notificationId ? { ...item, read_at: item.read_at ?? new Date().toISOString() } : item
        ));
      } else setMessage(result.message);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "تعذر تحديث الإشعار.");
    }
  }
  async function logout() {
    await logoutAccount();
    window.location.assign("/login");
  }
  const user = data?.user;
  if (initialLoading && !data)
    return (
      <main className="sw-page sw-dashboard-page" dir="rtl">
        <header className="sw-nav">
          <a className="sw-brand" href="/">
            <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
          </a>
          <a className="sw-nav-cta" href="/">
            العودة للرئيسية ↗
          </a>
        </header>
        <section className="sw-dashboard-state" role="status" aria-live="polite">
          <span className="sw-console-live" />
          <p className="sw-overline">SECURE WORKSPACE</p>
          <h1>
            جارٍ تجهيز <em>مساحة عملك.</em>
          </h1>
          <p>نتحقق من حسابك ونحمّل بياناته قبل عرض المنتجات والطلبات.</p>
        </section>
      </main>
    );
  if (loadError && !data)
    return (
      <main className="sw-page sw-dashboard-page" dir="rtl">
        <header className="sw-nav">
          <a className="sw-brand" href="/">
            <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
          </a>
          <a className="sw-nav-cta" href="/">
            العودة للرئيسية ↗
          </a>
        </header>
        <section className="sw-dashboard-state" role="alert">
          <p className="sw-overline">WORKSPACE CONNECTION</p>
          <h1>
            تعذر تحميل <em>مساحة العمل.</em>
          </h1>
          <p>
            تعذر الوصول إلى بيانات الحساب. بياناتك لم تُعرض على أنها فارغة، ولم يتم تغيير أي طلب أو
            مخزون.
          </p>
          <div className="sw-dashboard-state-actions">
            <button className="sw-button sw-button-gold" onClick={() => void refresh()}>
              إعادة المحاولة ↻
            </button>
            <a className="sw-button sw-button-quiet" href="/login">
              العودة لتسجيل الدخول
            </a>
          </div>
        </section>
      </main>
    );
  return (
    <main className="sw-page sw-dashboard-page" dir="rtl">
      <header className="sw-nav">
        <a className="sw-brand" href="/">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <nav>
          <a href="/">الرئيسية</a>
          <a href="/dashboard">لوحة التحكم</a>
          <a href="/agent-approvals">مركز مراجعة الوكلاء</a>
        </nav>
        <button className="sw-nav-cta" onClick={() => void logout()}>
          تسجيل الخروج ↗
        </button>
      </header>
      <div className="sw-dashboard-shell">
        <aside className="sw-dashboard-sidebar">
          <p className="sw-overline">WORKSPACE MENU</p>
          <a className="active" href="#overview">
            ◈ <span>نظرة عامة</span>
          </a>
          <a href="#product-management">
            ▦ <span>المنتجات</span>
          </a>
          <a href="#inventory">
            ▤ <span>المخزون</span>
          </a>
          <a href="#orders">
            ⇄ <span>الطلبات</span>
          </a>
          <a href="#stockout-referrals">
            ↗ <span>إحالات نفاد المخزون</span>
          </a>
          <a href="#stockout-history">
            ▤ <span>سجل الإحالات</span>
          </a>
          <a href="#notifications">
            ◉ <span>إشعارات الشبكة</span>
          </a>
          <a href="#channels">
            ⌘ <span>قنوات البيع</span>
            <small>قريبًا</small>
          </a>
          <a href="#network">
            ◇ <span>الشبكة</span>
            <small>قريبًا</small>
          </a>
          <a href="#analytics">
            ▥ <span>التحليلات</span>
          </a>
          <a href="#assistant">
            ✧ <span>مساعد الأعمال</span>
            <small>قريبًا</small>
          </a>
          <a href="#settings">
            ⚙ <span>الإعدادات</span>
          </a>
          <div className="sw-sidebar-bottom">
            <span className="sw-console-live" /> إصدار البداية · 01
          </div>
        </aside>
        <section className="sw-dashboard-wrap">
          <div className="sw-dashboard-heading" id="overview">
            <div>
              <p className="sw-overline">MERCHANT WORKSPACE / 01</p>
              <h1>
                مساحة <em>عملك.</em>
              </h1>
              <p>أهلًا {user?.full_name || "بك"} — كل شيء واضح في مكان واحد.</p>
            </div>
            <span className="sw-role-pill">
              {user?.role === "merchant" ? "تاجر" : user?.role === "supplier" ? "مورد" : "عميل"}
            </span>
          </div>
          {data && user?.role === "merchant" ? (
            <>
              <div className="sw-dashboard-metrics">
                <article>
                  <span>المنتجات</span>
                  <strong>{data.stats.products}</strong>
                  <small>منتجاتك المسجلة</small>
                </article>
                <article>
                  <span>الطلبات</span>
                  <strong>{data.stats.orders}</strong>
                  <small>إجمالي طلبات متجرك</small>
                </article>
                <article>
                  <span>بانتظار التأكيد</span>
                  <strong>{data.stats.pending}</strong>
                  <small>تحتاج إلى مراجعة</small>
                </article>
                <article>
                  <span>الطلبات المكتملة</span>
                  <strong>{data.stats.fulfilledOrders}</strong>
                  <small>عدد الطلبات المنفذة؛ لا يُعرض إجمالي مالي غير موثّق الدقة</small>
                </article>
                <article>
                  <span>وحدات المخزون</span>
                  <strong>
                    {data.products.reduce((sum, p) => sum + p.stock, 0).toLocaleString("ar-EG")}
                  </strong>
                  <small>إجمالي مخزون منتجاتك</small>
                </article>
                <article>
                  <span>قنوات البيع</span>
                  <strong>—</strong>
                  <small>لم يتم ربط قنوات خارجية بعد</small>
                </article>
              </div>
              <section className="sw-dashboard-panel" id="stockout-referrals">
                <p className="sw-overline">TRUSTED TRADE ROUTING</p>
                <h2>توجيه المنتج عند نفاد المخزون</h2>
                <p className="sw-scenario-note">يمكن إنشاء إحالة لمنتج موثق الهوية بعد 3 مبيعات مكتملة على الأقل، إلى تاجر آخر لديه المنتج نفسه متوفرًا. الإحالات محدودة بثلاث محاولات، وبعد الثالثة يُخفى العرض تلقائيًا.</p>
                <form className="sw-form" onSubmit={createReferral}>
                  <label>
                    المنتج النافد من متجرك
                    <select value={routeOriginId} onChange={(event) => { const id = event.target.value; setRouteOriginId(id); setRouteReceiverId(""); void loadReferralCandidates(id); }} required>
                      <option value="">اختر المنتج</option>
                      {(data.products ?? []).filter((product) => product.currency_definition_is_current !== 0 && product.stock === 0 && Boolean(product.canonical_product_id) && product.status === "active" && product.identity_verification_status === "verified" && Boolean(product.manufacturing_year) && (product.fulfilled_sales ?? 0) >= 3).map((product) => (
                        <option key={product.id} value={product.id}>{product.title}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    التاجر المستقبِل — منتج مطابق متوفر
                    <select value={routeReceiverId} onChange={(event) => setRouteReceiverId(event.target.value)} required disabled={!routeOriginId}>
                      <option value="">اختر المنتج المطابق</option>
                      {candidateProducts.map((product) => (
                        <option key={product.id} value={product.id}>{product.title} — {money(product.price_minor, product.currency, product.currency_minor_unit_precision)}</option>
                      ))}
                    </select>
                  </label>
                  <button className="sw-button sw-button-gold" type="submit" disabled={busy || !routeOriginId || !routeReceiverId}>
                    {busy ? "جارٍ التحقق..." : "إنشاء الإحالة"}
                  </button>
                </form>
                {(data.products ?? []).filter((product) => product.currency_definition_is_current !== 0 && product.stock === 0 && product.status === "active" && product.identity_verification_status === "verified" && Boolean(product.manufacturing_year) && (product.fulfilled_sales ?? 0) >= 3).length === 0 ? (
                  <p className="sw-form-hint">لا يوجد حاليًا منتج نافد يستوفي شروط الإحالة. يلزم توثيق الهوية، وتسجيل سنة الصنع، وثلاث مبيعات مكتملة على الأقل.</p>
                ) : null}
                {routeOriginId && candidateProducts.length === 0 ? (
                  <p className="sw-form-hint">لم نعثر على تاجر آخر لديه المنتج نفسه متوفرًا. لم تُنشأ إحالة.</p>
                ) : null}
              </section>
              <section className="sw-dashboard-panel" id="stockout-history">
                <p className="sw-overline">ROUTE AUDIT TRAIL</p>
                <h2>سجل إحالات نفاد المخزون</h2>
                {routeHistory.length === 0 ? <p className="sw-form-hint">لا توجد إحالات مسجلة في حسابك حتى الآن.</p> : (
                  <ul className="sw-notification-list">
                    {routeHistory.map((route) => (
                      <li key={route.id}>
                        <strong>المحاولة {route.attempt_no} من 3 · {route.direction === "origin" ? "إحالة من متجرك" : "إحالة واردة"}</strong>
                        <p>{route.original_product_title} ← {route.receiving_product_title}</p>
                        <p>{route.original_merchant_name} ← {route.receiving_merchant_name}</p>
                        <small>الحالة: {stockoutRouteStatusLabel(route.route_status)} · {new Date(route.created_at).toLocaleString("ar-EG")}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="sw-dashboard-panel" id="notifications">
                <p className="sw-overline">MERCHANT INBOX</p>
                <h2>إشعارات الشبكة</h2>
                {notifications.length === 0 ? <p className="sw-form-hint">لا توجد إشعارات حتى الآن.</p> : (
                  <ul className="sw-notification-list">
                    {notifications.map((notification) => (
                      <li key={notification.id} className={notification.read_at ? "is-read" : "is-unread"}>
                        <strong>{notification.title}</strong>
                        <p>{notification.message}</p>
                        <small>{new Date(notification.created_at).toLocaleString("ar-EG")}</small>
                        {!notification.read_at ? (
                          <button className="sw-button sw-button-quiet" type="button" onClick={() => void markNotificationRead(notification.id)}>
                            تحديد كمقروء
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="sw-dashboard-panel sw-merchant-scenario" id="analytics">
                <div className="sw-scenario-heading"><div><p className="sw-overline">PRIVATE WORKSPACE / DECISION TOOLS</p><h2>حاسبة القرار التجاري</h2></div><span className="sw-role-pill">تجربة داخلية</span></div>
                <p className="sw-scenario-note">غيّر الأرقام لمراجعة هامش الوحدة وفجوة المخزون. هذه حسبة إرشادية وليست بيانات مؤكدة من الموردين.</p>
                <div className="sw-scenario-fields">
                  <label>سعر البيع بالجنيه<input type="number" min="0" value={scenarioPrice} onChange={e => setScenarioPrice(e.target.value)} /></label>
                  <label>تكلفة الوحدة<input type="number" min="0" value={scenarioCost} onChange={e => setScenarioCost(e.target.value)} /></label>
                  <label>المخزون الحالي<input type="number" min="0" value={scenarioStock} onChange={e => setScenarioStock(e.target.value)} /></label>
                  <label>الطلب المتوقع<input type="number" min="0" value={scenarioDemand} onChange={e => setScenarioDemand(e.target.value)} /></label>
                </div>
                <div className="sw-scenario-readouts" aria-live="polite">
                  <article><span>هامش الوحدة</span><strong>{money((Number(scenarioPrice)||0)*100-(Number(scenarioCost)||0)*100, "EGP", 2)}</strong></article>
                  <article><span>نسبة الهامش</span><strong>{(Number(scenarioPrice)>0?((Number(scenarioPrice)-Number(scenarioCost))/Number(scenarioPrice))*100:0).toLocaleString("ar-EG",{maximumFractionDigits:1})}%</strong></article>
                  <article><span>فجوة المخزون</span><strong>{Math.max(0,Math.floor(Number(scenarioDemand)||0)-Math.floor(Number(scenarioStock)||0)).toLocaleString("ar-EG")}</strong></article>
                  <article><span>الإيراد المحتمل للمخزون</span><strong>{money(Math.min(Math.max(0,Math.floor(Number(scenarioStock)||0)),Math.max(0,Math.floor(Number(scenarioDemand)||0)))*Math.max(0,Number(scenarioPrice)||0)*100, "EGP", 2)}</strong></article>
                </div>
              </section>
              <div className="sw-dashboard-columns">
                <section className="sw-dashboard-panel" id="product-management">
                  <p className="sw-overline">PRODUCT MANAGEMENT</p>
                  <h2>إضافة منتج</h2>
                  <form className="sw-form" onSubmit={addProduct}>
                    <label>
                      اسم المنتج
                      <input
                        name="title"
                        required
                        minLength={2}
                        maxLength={100}
                        placeholder="مثال: حقيبة سفر"
                      />
                    </label>
                    <div className="sw-form-two">
                      <label>
                        الصنف الرئيسي
                        <select value={categoryMain} onChange={(event) => { setCategoryMain(event.target.value); setCategorySub(PRODUCT_CATEGORIES.find((item) => item.name === event.target.value)?.subs[0] || "منتج غير مصنف"); }} disabled={customCategory}>
                          {PRODUCT_CATEGORIES.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
                        </select>
                      </label>
                      <label>
                        الصنف الفرعي
                        <select value={categorySub} onChange={(event) => setCategorySub(event.target.value)} disabled={customCategory}>
                          {(PRODUCT_CATEGORIES.find((item) => item.name === categoryMain)?.subs || []).map((sub) => <option key={sub} value={sub}>{sub}</option>)}
                        </select>
                      </label>
                      <label>
                        عملة البيع
                        <select name="currency" value={selectedCurrency} onChange={(event) => setSelectedCurrency(event.target.value)} required>
                          {currencyOptions.map((item) => <option key={item.currency_code} value={item.currency_code}>{item.currency_code} · {item.iso_numeric_code}</option>)}
                        </select>
                      </label>
                      <label>
                        سعر البيع ({selectedCurrency})
                        <input
                          name="price"
                          type="number"
                          required
                          min={currencyOptions.find((item) => item.currency_code === selectedCurrency) ? 10 ** -currencyOptions.find((item) => item.currency_code === selectedCurrency)!.minor_unit_precision : 0}
                          max="100000000"
                          step={currencyOptions.find((item) => item.currency_code === selectedCurrency) ? 10 ** -currencyOptions.find((item) => item.currency_code === selectedCurrency)!.minor_unit_precision : 0.01}
                          placeholder="250"
                        />
                      </label>
                    </div>
                    {currencyOptions.length === 0 ? <p className="sw-form-hint">لا توجد عملات معاملات معتمدة حاليًا. لن يُنشأ المنتج حتى تتوفر عملة معتمدة في سجل العملات.</p> : null}
                    <p className="sw-form-hint">السعر الذي تدخله هو سعر البيع الذي حدّده التاجر، ويظهر للعميل كما هو دون إضافة عمولة SWENETR إليه. العمولة الإجمالية 2.5% بصورة مستقلة؛ يتحمل المشتري 1.25% ويتحمل التاجر 1.25%. يُوزّع إجمالي العمولة: 50% للمشروع، و10% لجمعية التجار، و20% للمسار الأفقي، و20% للمسار الرأسي. يُعالج كل مسار بصورة مستقلة؛ وإذا غاب مسار أو مستفيد مستحق، تذهب حصته إلى فائض الميزانية ولا تنتقل إلى المسار الآخر.</p>
                    <input type="hidden" name="category" value={customCategory ? (String(categoryMain === "أخرى / صنف جديد" ? "أخرى / صنف جديد" : categoryMain) + " / " + categorySub).slice(0, 120) : (categoryMain + " / " + categorySub).slice(0, 120)} />
                    <p className="sw-overline">مطابقة المنتج لجمعية التجار — املأ المواصفات الدقيقة إن توفرت</p>
                    <div className="sw-form-two">
                      <label>العلامة التجارية<input name="brand" maxLength={80} placeholder="مثال: Samsung" /></label>
                      <label>الموديل<input name="model" maxLength={120} placeholder="مثال: Galaxy S26" /></label>
                      <label>سنة الصنع<input name="manufacturingYear" maxLength={10} inputMode="numeric" placeholder="مثال: 2025" /></label>
                      <label>اللون<input name="color" maxLength={60} placeholder="مثال: أسود" /></label>
                      <label>الحالة
                        <select name="condition" defaultValue="new">
                          <option value="new">جديد</option>
                          <option value="used">مستعمل</option>
                          <option value="refurbished">مجدّد</option>
                          <option value="other">غير محدد</option>
                        </select>
                      </label>
                      <label>السعة<input name="capacitySpec" maxLength={80} placeholder="مثال: 256GB" /></label>
                      <label>الذاكرة<input name="memorySpec" maxLength={80} placeholder="مثال: 12GB RAM" /></label>
                      <label>الإصدار / المنطقة<input name="regionVersion" maxLength={80} placeholder="اختياري" /></label>
                      <label>النسخة / المتغير<input name="variant" maxLength={120} placeholder="اختياري" /></label>
                      <label>الباركود / GTIN<input name="barcode" maxLength={80} placeholder="اختياري" /></label>
                    </div>
                    <label className="sw-custom-category-toggle"><input type="checkbox" checked={customCategory} onChange={(event) => { setCustomCategory(event.target.checked); if (event.target.checked) { setCategoryMain("أخرى / صنف جديد"); setCategorySub(""); } else { setCategoryMain(PRODUCT_CATEGORIES[0].name); setCategorySub(PRODUCT_CATEGORIES[0].subs[0]); } }} /> المنتج غير موجود في التصنيف؟ أضف صنفًا جديدًا</label>
                    {customCategory && <label>اسم الصنف الجديد<input name="customCategory" required minLength={2} maxLength={50} placeholder="اكتب اسم الصنف الجديد" onChange={(event) => setCategorySub(event.target.value)} /></label>}
                    <div className="sw-form-two">
                      <label>
                        المخزون
                        <input
                          name="stock"
                          type="number"
                          required
                          min="0"
                          max="1000000"
                          step="1"
                          defaultValue="1"
                        />
                      </label>
                      <label>
                        وصف مختصر
                        <input name="description" maxLength={600} placeholder="تفاصيل المنتج" />
                      </label>
                    </div>
                    <button className="sw-button sw-button-gold sw-submit" disabled={busy}>
                      {busy ? "جارٍ الحفظ..." : "حفظ المنتج ↗"}
                    </button>
                  </form>
                </section>
                <section className="sw-dashboard-panel" id="inventory">
                  <p className="sw-overline">YOUR INVENTORY</p>
                  <h2>منتجاتي</h2>
                  {data.products.length ? (
                    data.products.map((p) => (
                      <div className="sw-dashboard-list" key={p.id}>
                        <div>
                          <strong>{p.title}</strong>
                          <small>
                            {p.category} · مخزون: {p.stock}
                          </small>
                          {p.stock === 0 && p.status === "active" ? (
                            <div className="sw-owner-policy-form">
                              <label>كمية إعادة التزويد
                                <input
                                  type="number"
                                  min={1}
                                  max={1000000}
                                  step={1}
                                  value={restockQuantities[p.id] ?? "1"}
                                  disabled={busy || Boolean(restockIdempotencyKeys[p.id])}
                                  onChange={(event) => setRestockQuantities((current) => ({ ...current, [p.id]: event.target.value }))}
                                />
                              </label>
                              <button
                                type="button"
                                className="sw-button sw-button-gold"
                                disabled={busy}
                                onClick={() => void restockProduct(p.id)}
                              >
                                إضافة مخزون وإغلاق حالة النفاد
                              </button>
                              {restockIdempotencyKeys[p.id] ? (
                                <small role="status">إعادة المحاولة ستستخدم مفتاح العملية والكمية نفسيهما لمنع الإضافة المكررة.</small>
                              ) : null}
                            </div>
                          ) : null}
                          {p.currency_definition_is_current === 0 ? (
                            <>
                              <small role="status">العملة أو دقتها تغيّرت؛ المنتج مخفي عن المشترين حتى إعادة التسعير</small>
                              <button type="button" className="sw-button sw-button-gold" disabled={busy || currencyOptions.length === 0} onClick={() => {
                                setEditingProductId(p.id);
                                setRepriceValue("");
                                setRepriceCurrency(currencyOptions.some((item) => item.currency_code === p.currency)
                                  ? p.currency
                                  : currencyOptions[0]?.currency_code ?? "");
                              }}>إعادة تسعير المنتج</button>
                              {editingProductId === p.id ? (
                                <div className="sw-owner-policy-form">
                                  <label>السعر الجديد وفق دقة العملة النشطة
                                    <input type="number" min={0} step="any" value={repriceValue} onChange={(event) => setRepriceValue(event.target.value)} />
                                  </label>
                                  <label>عملة التسعير
                                    <select value={repriceCurrency} onChange={(event) => setRepriceCurrency(event.target.value)}>
                                      {currencyOptions.map((item) => <option key={item.currency_code} value={item.currency_code}>{item.currency_code} · {item.minor_unit_precision} منازل عشرية</option>)}
                                    </select>
                                  </label>
                                  <button type="button" className="sw-button sw-button-gold" disabled={busy || !repriceValue || !repriceCurrency} onClick={() => void repriceProduct(p.id)}>حفظ السعر ولقطة العملة</button>
                                  <button type="button" className="sw-delete-product" disabled={busy} onClick={() => setEditingProductId("")}>إلغاء</button>
                                </div>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                        <div className="sw-inventory-actions"><b>{money(listedPriceMinor(p.price_minor), p.currency, p.currency_minor_unit_precision)}</b><button type="button" className="sw-delete-product" disabled={busy} onClick={() => void removeProduct(p.id, p.title)}>حذف المنتج</button></div>
                      </div>
                    ))
                  ) : (
                    <p className="sw-empty-small">لم تضف منتجات بعد. أضف أول منتج من النموذج.</p>
                  )}
                </section>
              </div>
              <section className="sw-dashboard-panel sw-orders-panel" id="orders">
                <p className="sw-overline">ORDER OPERATIONS</p>
                <h2>الطلبات</h2>
                {data.orders.length ? (
                  data.orders.map((o) => (
                    <div className="sw-order-row" key={o.id}>
                      <div>
                        <strong>{o.product_title}</strong>
                        <span>
                          {o.customer_name} · {o.remaining_quantity} من أصل {o.quantity} قطعة متبقية · {orderAmount(o)}
                        </span>
                        {o.commission_payer_tahawy_rule_version === "commission-payer-v3-equal-125bp-tahawy"
                          ? o.remaining_seller_commission_tahawy != null && o.remaining_seller_net_tahawy != null
                            ? <small>حصة البائع الدقيقة 1.25% (TAHAWY): {formatTahawyCurrencyAmount(o.remaining_seller_commission_tahawy, o.currency, "ar-EG", o.currency_minor_unit_precision ?? undefined)} · صافي البائع الدقيق للكمية المتبقية: {formatTahawyCurrencyAmount(o.remaining_seller_net_tahawy, o.currency, "ar-EG", o.currency_minor_unit_precision ?? undefined)}</small>
                            : <small>بيانات حصة البائع الدقيقة بوحدات TAHAWY غير متاحة للتحقق.</small>
                          : o.commission_snapshot_required === 1 && o.remaining_seller_commission_minor !== null && o.remaining_seller_commission_minor !== undefined && o.remaining_seller_net_minor !== null && o.remaining_seller_net_minor !== undefined ? (
                            <small>{o.commission_policy_version === "commission-policy-v5-ordinary-250bp-shared-payers"
                              ? "حصة البائع 1.25%"
                              : "حصة البائع المسجلة وفق السياسة التاريخية"}: {money(o.remaining_seller_commission_minor, o.currency, o.currency_minor_unit_precision)} · صافي البائع التقديري للكمية المتبقية: {money(o.remaining_seller_net_minor, o.currency, o.currency_minor_unit_precision)}</small>
                          ) : null}
                        <small>
                          #{o.id.slice(0, 8)} · {o.status}
                        </small>
                      </div>
                      <div className="sw-order-actions">
                        {o.status === "pending" && (
                          <button disabled={busy} onClick={() => void status(o.id, "accepted")}>
                            قبول
                          </button>
                        )}
                        {o.status === "accepted" && (
                          <button disabled={busy} onClick={() => void status(o.id, "fulfilled")}>
                            تم التنفيذ
                          </button>
                        )}
                        {(o.status === "pending" || o.status === "accepted") && o.remaining_quantity > 1 && (
                          <div className="sw-order-partial-cancel">
                            <label>كمية الإلغاء الجزئي</label>
                            <input type="number" min={1} max={o.remaining_quantity - 1} step={1}
                              value={partialCancelQuantity[o.id] ?? "1"}
                              onChange={event => setPartialCancelQuantity(current => ({ ...current, [o.id]: event.target.value }))} />
                            <label>سبب الإلغاء</label>
                            <input type="text" maxLength={500}
                              value={partialCancelReason[o.id] ?? "تعذر توفير جزء من الكمية"}
                              onChange={event => setPartialCancelReason(current => ({ ...current, [o.id]: event.target.value }))} />
                            <button disabled={busy} onClick={() => void partiallyCancelMerchantOrder(o.id, o.remaining_quantity)}>
                              إلغاء الكمية المحددة وإعادتها للمخزون
                            </button>
                          </div>
                        )}
                        {(o.status === "pending" || o.status === "accepted") && (
                          <button
                            className="cancel"
                            disabled={busy}
                            onClick={() => void status(o.id, "cancelled")}
                          >
                            إلغاء
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="sw-empty-small">
                    ستظهر الطلبات هنا عندما يطلب عميل منتجًا من متجرك.
                  </p>
                )}
              </section>
              <TahawyPendingCommissionPanel status={tahawyStatus} loading={tahawyLoading} language="ar" />
            </>
          ) : (
            <section className="sw-dashboard-panel">
              <p className="sw-overline">WORKSPACE</p>
              <h2>{user?.role === "supplier" ? "مساحة المورد" : "مساحة العميل"}</h2>
              <p className="sw-body">
                تم تسجيل الدخول بنجاح. أدوات إدارة الموردين والعملاء المتقدمة ستظهر هنا عند تفعيلها
                ضمن مراحل المشروع.
              </p>
              <a className="sw-button sw-button-gold" href="/#catalog">
                استكشاف المنتجات ↗
              </a>
            </section>
          )}
          {message && (
            <div className="sw-toast" role="status">
              <p>{message}</p>
              <button onClick={() => setMessage("")}>×</button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
