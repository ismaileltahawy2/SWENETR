import { createFileRoute } from "@tanstack/react-router";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { formatMinorCurrency, formatMinorCurrencyExact } from "@/lib/commerce/format-minor-currency";
import { workspacePathForRole } from "@/lib/auth/workspace-routing";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  createProduct,
  createStockoutReferral,
  deleteMerchantProduct,
  replenishMerchantProductStock,
  getMerchantDashboard,
  listMyNotifications,
  listMyStockoutReferrals,
  listStockoutReferralCandidates,
  logoutAccount,
  markMyNotificationRead,
  updateOrderStatus,
  updateMerchantProduct,
} from "@/lib/api/commerce.functions";
export const Route = createFileRoute("/dashboard")({ component: DashboardPage });
function listedPriceMinor(priceMinor: number): number {
  // Display the merchant's recorded price without adding SWENETR commission.
  return priceMinor;
}
function money(minor: number, currency = "EGP") {
  return new Intl.NumberFormat("ar-EG", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}
function stockoutRouteStatusLabel(status: string) {
  if (status === "listing_hidden") return "تم إخفاء العرض بعد المحاولة الثالثة";
  if (status === "restock_notified") return "تم إرسال الإشعار";
  return "تم تسجيل الإحالة";
}

type StockoutRouteHistory = Awaited<ReturnType<typeof listMyStockoutReferrals>>["routes"];

function activeRouteChainIds(routes: StockoutRouteHistory, sourceProductId: string): string[] {
  const incoming = routes.filter((route) =>
    route.receiving_product_id === sourceProductId
    && route.chain_id !== null
    && route.chain_sequence_no !== null
    && route.chain_sequence_no < 3
    && route.route_status !== "listing_hidden"
  );
  return [...new Set(incoming
    .filter((route) => !routes.some((later) =>
      later.chain_id === route.chain_id
      && (later.chain_sequence_no ?? 0) > (route.chain_sequence_no ?? 0)
    ))
    .map((route) => route.chain_id)
    .filter((id): id is string => Boolean(id)))];
}
function DashboardPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getMerchantDashboard>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [candidateProducts, setCandidateProducts] = useState<Awaited<ReturnType<typeof listStockoutReferralCandidates>>["candidates"]>([]);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [notifications, setNotifications] = useState<Awaited<ReturnType<typeof listMyNotifications>>["notifications"]>([]);
  const [routeHistory, setRouteHistory] = useState<Awaited<ReturnType<typeof listMyStockoutReferrals>>["routes"]>([]);
  const [routeOriginId, setRouteOriginId] = useState("");
  const [routeReceiverId, setRouteReceiverId] = useState("");
  const [restockQuantities, setRestockQuantities] = useState<Record<string, string>>({});
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [scenarioPrice, setScenarioPrice] = useState("500");
  const [scenarioCost, setScenarioCost] = useState("320");
  const [scenarioStock, setScenarioStock] = useState("12");
  const [scenarioDemand, setScenarioDemand] = useState("20");
  const [categoryMain, setCategoryMain] = useState<string>(PRODUCT_CATEGORIES[0].name);
  const [categorySub, setCategorySub] = useState<string>(PRODUCT_CATEGORIES[0].subs[0]);
  const [customCategory, setCustomCategory] = useState(false);
  const hasLoadedData = useRef(false);
  const candidateRequestVersion = useRef(0);
  const referralIdempotencyKeys = useRef(new Map<string, string>());
  const restockIdempotencyKeys = useRef(new Map<string, string>());
  const productCreationIdempotencyKeys = useRef(new Map<string, string>());
  const productUpdateIdempotencyKeys = useRef(new Map<string, string>());
  const productDeleteIdempotencyKeys = useRef(new Map<string, string>());
  const refresh = useCallback(async function refreshDashboard() {
    try {
      const d = await getMerchantDashboard();
      hasLoadedData.current = true;
      setData(d);
      setLoadError(false);
      try {
        const inbox = await listMyNotifications();
        setNotifications(inbox.notifications);
      } catch {
        setNotifications([]);
      }
      try {
        const history = await listMyStockoutReferrals();
        setRouteHistory(history.routes);
      } catch {
        setRouteHistory([]);
      }
      if (!d.user) window.location.replace("/login");
      else if (d.user.role !== "merchant") window.location.replace(workspacePathForRole(d.user.role));
    } catch {
      if (!hasLoadedData.current) setLoadError(true);
      setMessage("تعذر الاتصال ببيانات مساحة العمل. لم نعرض لوحة فارغة على أنها بيانات حسابك.");
    } finally {
      setInitialLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    return () => { candidateRequestVersion.current += 1; };
  }, [refresh]);
  async function addProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    const f = new FormData(el);
    const price = Number(f.get("price") || 0);
    const stock = Number(f.get("stock") || 0);
    setMessage("");
    if (!Number.isFinite(price) || price < 0.01 || price > 100000000) {
      setMessage("السعر يجب أن يكون أكبر من صفر ولا يتجاوز 100,000,000 جنيه.");
      return;
    }
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) {
      setMessage("المخزون يجب أن يكون عددًا صحيحًا من صفر إلى 1,000,000.");
      return;
    }

    const productPayload = {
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
      stock,
    };
    const payloadSignature = JSON.stringify(productPayload);
    const storageKey = `sw-enetr:product-create:${payloadSignature}`;
    let idempotencyKey = productCreationIdempotencyKeys.current.get(payloadSignature);
    if (!idempotencyKey) {
      try {
        const storedKey = window.sessionStorage.getItem(storageKey);
        if (storedKey && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storedKey)) {
          idempotencyKey = storedKey;
        }
      } catch {
        // In-memory retry protection remains available when session storage is blocked.
      }
      idempotencyKey ??= crypto.randomUUID();
      productCreationIdempotencyKeys.current.set(payloadSignature, idempotencyKey);
      try { window.sessionStorage.setItem(storageKey, idempotencyKey); } catch {
        // The same mounted form still retains the key in its ref map.
      }
    }

    setBusy(true);
    try {
      const r = await createProduct({ data: { ...productPayload, idempotencyKey } });
      if (r.ok) {
        productCreationIdempotencyKeys.current.delete(payloadSignature);
        try { window.sessionStorage.removeItem(storageKey); } catch {
          // A stale key is harmless: a subsequent intentional submission has a different payload or new key.
        }
        setMessage(r.replayed ? "تم تأكيد إضافة المنتج السابق دون إنشاء نسخة مكررة." : "تمت إضافة المنتج بنجاح.");
        el.reset();
        await refresh();
      } else setMessage(r.message);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "تعذر إضافة المنتج. أعد المحاولة بالبيانات نفسها.");
    } finally {
      setBusy(false);
    }
  }
  async function replenishProductStock(productId: string) {
    const quantity = Number(restockQuantities[productId] ?? "");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000000) {
      setMessage("كمية الإضافة يجب أن تكون عددًا صحيحًا من 1 إلى 1,000,000.");
      return;
    }
    const requestIdentity = JSON.stringify([productId, quantity]);
    const storageKey = `sw-enetr:product-restock:${requestIdentity}`;
    let idempotencyKey = restockIdempotencyKeys.current.get(requestIdentity);
    if (!idempotencyKey) {
      try {
        const saved = window.sessionStorage.getItem(storageKey);
        if (saved && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved)) idempotencyKey = saved;
      } catch { /* retain in-memory retry protection */ }
      idempotencyKey ??= crypto.randomUUID();
      restockIdempotencyKeys.current.set(requestIdentity,idempotencyKey);
      try { window.sessionStorage.setItem(storageKey,idempotencyKey); } catch { /* memory fallback */ }
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await replenishMerchantProductStock({
        data: { productId, quantity, idempotencyKey },
      });
      if (result.ok) {
        restockIdempotencyKeys.current.delete(requestIdentity);
        try { window.sessionStorage.removeItem(storageKey); } catch { /* stale key is harmless */ }
        setRestockQuantities((items) => ({ ...items, [productId]: "" }));
        setMessage(result.repeated
          ? "تم التحقق من إضافة المخزون السابقة دون تكرارها."
          : result.restockEpochStarted
            ? "تمت إضافة المخزون وبدء دورة إعادة توافر جديدة."
            : "تمت إضافة المخزون بنجاح.");
        await refresh();
      } else {
        setMessage(result.message);
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "تعذر تأكيد إضافة المخزون. أعد المحاولة بنفس البيانات.");
    } finally {
      setBusy(false);
    }
  }
  async function editProduct(e: FormEvent<HTMLFormElement>, productId: string) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const price = Number(form.get("price") || 0);
    if (!Number.isFinite(price) || price < 0.01 || price > 100000000) {
      setMessage("السعر يجب أن يكون أكبر من صفر ولا يتجاوز 100,000,000 جنيه.");
      return;
    }
    const payload = {
      productId,
      title: String(form.get("title") || ""),
      description: String(form.get("description") || ""),
      category: String(form.get("category") || ""),
      price,
    };
    const signature = JSON.stringify(payload);
    const storageKey = `sw-enetr:product-update:${signature}`;
    let idempotencyKey = productUpdateIdempotencyKeys.current.get(signature);
    if (!idempotencyKey) {
      try {
        const saved = window.sessionStorage.getItem(storageKey);
        if (saved && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved)) idempotencyKey = saved;
      } catch { /* retain in-memory retry protection */ }
      idempotencyKey ??= crypto.randomUUID();
      productUpdateIdempotencyKeys.current.set(signature,idempotencyKey);
      try { window.sessionStorage.setItem(storageKey,idempotencyKey); } catch { /* memory fallback */ }
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await updateMerchantProduct({ data: { ...payload,idempotencyKey } });
      if (result.ok) {
        productUpdateIdempotencyKeys.current.delete(signature);
        try { window.sessionStorage.removeItem(storageKey); } catch { /* stale key is harmless */ }
        setEditingProductId(null);
        setMessage(result.replayed
          ? "تم تأكيد التعديل السابق دون تكرار العملية."
          : "تم تحديث بيانات العرض. الطلبات السابقة تحتفظ بأسعارها وبيانات عملتها الأصلية.");
        await refresh();
      } else {
        setMessage(result.message);
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "تعذر تأكيد تعديل المنتج. أعد المحاولة بالبيانات نفسها.");
    } finally {
      setBusy(false);
    }
  }
  async function removeProduct(id: string, title: string) {
    if (!window.confirm(`هل تريد حذف «${title}» من قائمة منتجات متجرك؟`)) return;
    const storageKey = `sw-enetr:product-delete:${id}`;
    let idempotencyKey = productDeleteIdempotencyKeys.current.get(id);
    if (!idempotencyKey) {
      try {
        const saved = window.sessionStorage.getItem(storageKey);
        if (saved && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved)) idempotencyKey = saved;
      } catch { /* retain in-memory retry protection */ }
      idempotencyKey ??= crypto.randomUUID();
      productDeleteIdempotencyKeys.current.set(id,idempotencyKey);
      try { window.sessionStorage.setItem(storageKey,idempotencyKey); } catch { /* memory fallback */ }
    }
    setBusy(true);
    setMessage("");
    try {
      const r = await deleteMerchantProduct({ data: { productId:id,idempotencyKey } });
      if (r.ok) {
        productDeleteIdempotencyKeys.current.delete(id);
        try { window.sessionStorage.removeItem(storageKey); } catch { /* stale key is harmless */ }
        setMessage(r.replayed
          ? "تم تأكيد الحذف السابق دون تكرار العملية."
          : "تم حذف المنتج من متجرك وإخفاؤه من واجهة العرض.");
        await refresh();
      } else setMessage(r.message);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "تعذر حذف المنتج. أعد المحاولة للعملية نفسها.");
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
  async function loadReferralCandidates(originalProductId: string) {
    const requestVersion = ++candidateRequestVersion.current;
    setCandidateProducts([]);
    setCandidateLoading(Boolean(originalProductId));
    if (!originalProductId) return;
    const chainIds = activeRouteChainIds(routeHistory, originalProductId);
    if (chainIds.length > 1) {
      setCandidateLoading(false);
      setMessage("يوجد أكثر من مسار إحالة نشط لهذا المنتج. لم نعرض مستقبِلين حتى يتم تحديد السلسلة الصحيحة.");
      return;
    }
    const alreadyInChain = routeHistory.some((route) =>
      route.original_product_id === originalProductId || route.receiving_product_id === originalProductId
    );
    if (alreadyInChain && chainIds.length === 0) {
      setCandidateLoading(false);
      setMessage("هذا المنتج مرتبط بسلسلة إحالة سابقة لا يمكن تغييرها أو بدء مسار بديل منها.");
      return;
    }
    try {
      const result = await listStockoutReferralCandidates({
        data: { originalProductId, ...(chainIds[0] ? { routeChainId: chainIds[0] } : {}) },
      });
      if (requestVersion !== candidateRequestVersion.current) return;
      setCandidateProducts(result.candidates);
      setCandidateLoading(false);
    } catch {
      if (requestVersion !== candidateRequestVersion.current) return;
      setCandidateProducts([]);
      setCandidateLoading(false);
      setMessage("تعذر تحميل التجار المطابقين. لم يتم إنشاء أي إحالة.");
    }
  }
  async function createReferral(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!routeOriginId || !routeReceiverId) {
      setMessage("اختر المنتج النافد والمنتج المطابق المتوفر أولًا.");
      return;
    }
    const activeChainIds = activeRouteChainIds(routeHistory, routeOriginId);
    const productAlreadyInChain = routeHistory.some((route) =>
      route.original_product_id === routeOriginId || route.receiving_product_id === routeOriginId
    );
    if (activeChainIds.length > 1) {
      setMessage("يوجد أكثر من مسار إحالة نشط لهذا المنتج. لم ننشئ إحالة لتجنب ربطها بسلسلة خاطئة؛ يلزم تحديد المسار المقصود.");
      return;
    }
    if (productAlreadyInChain && activeChainIds.length === 0) {
      setMessage("هذا المنتج مرتبط بسلسلة إحالة سابقة لا يمكن تغييرها أو بدء مسار بديل منها. راجع آخر حالة في سجل الإحالات.");
      return;
    }
    const routeChainId = activeChainIds[0];
    const requestIdentity = JSON.stringify([routeOriginId, routeReceiverId]);
    const storageKey = `sw-enetr:stockout-referral:${requestIdentity}`;
    let idempotencyKey = referralIdempotencyKeys.current.get(requestIdentity);
    if (!idempotencyKey) {
      try {
        const saved = window.sessionStorage.getItem(storageKey);
        if (saved && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved)) idempotencyKey = saved;
      } catch { /* retain in-memory retry protection */ }
      idempotencyKey ??= crypto.randomUUID();
      referralIdempotencyKeys.current.set(requestIdentity,idempotencyKey);
      try { window.sessionStorage.setItem(storageKey,idempotencyKey); } catch { /* memory fallback */ }
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await createStockoutReferral({
        data: {
          originalProductId: routeOriginId,
          receivingProductId: routeReceiverId,
          ...(routeChainId ? { routeChainId } : {}),
          idempotencyKey,
        },
      });
      setMessage(result.ok ? result.message ?? "تم تسجيل الإحالة." : result.message);
      if (result.ok) {
        referralIdempotencyKeys.current.delete(requestIdentity);
        try { window.sessionStorage.removeItem(storageKey); } catch { /* stale key is harmless */ }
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
                  <span>المبيعات المكتملة</span>
                  <strong>
                    {data.stats.salesByCurrency.length > 0
                      ? data.stats.salesByCurrency.map((entry) => (
                          <span key={`${entry.currency}:${entry.currency_minor_digits ?? "unknown"}`} className="sw-dashboard-sales-total">
                            {formatMinorCurrencyExact(entry.salesMinorExact, entry.currency, entry.currency_minor_digits) ?? `قيمة غير معروضة — دقة ${entry.currency} غير محددة`}
                          </span>
                        ))
                      : "لا توجد مبيعات مكتملة"}
                  </strong>
                  <small>مجمعة بشكل مستقل لكل عملة ودقتها</small>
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
                    <select value={routeOriginId} onChange={(event) => { const id = event.target.value; setRouteOriginId(id); setRouteReceiverId(""); void loadReferralCandidates(id); }} required disabled={busy}>
                      <option value="">اختر المنتج</option>
                      {(data.products ?? []).filter((product) => product.stock === 0 && Boolean(product.canonical_product_id) && product.status === "active" && product.identity_verification_status === "verified" && Boolean(product.manufacturing_year) && (product.fulfilled_sales ?? 0) >= 3).map((product) => (
                        <option key={product.id} value={product.id}>{product.title}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    التاجر المستقبِل — منتج مطابق متوفر
                    <select value={routeReceiverId} onChange={(event) => setRouteReceiverId(event.target.value)} required disabled={busy || !routeOriginId || candidateLoading}>
                      <option value="">{candidateLoading ? "جارٍ البحث عن منتجات مطابقة..." : "اختر المنتج المطابق"}</option>
                      {candidateProducts.map((product) => (
                        <option key={product.id} value={product.id}>{product.title} — {formatMinorCurrency(product.price_minor, product.currency, product.currency_minor_digits) ?? "السعر — دقة العملة غير محددة"}</option>
                      ))}
                    </select>
                  </label>
                  <button className="sw-button sw-button-gold" type="submit" disabled={busy || !routeOriginId || !routeReceiverId}>
                    {busy ? "جارٍ التحقق..." : "إنشاء الإحالة"}
                  </button>
                </form>
                {(data.products ?? []).filter((product) => product.stock === 0 && product.status === "active" && product.identity_verification_status === "verified" && Boolean(product.manufacturing_year) && (product.fulfilled_sales ?? 0) >= 3).length === 0 ? (
                  <p className="sw-form-hint">لا يوجد حاليًا منتج نافد يستوفي شروط الإحالة. يلزم توثيق الهوية، وتسجيل سنة الصنع، وثلاث مبيعات مكتملة على الأقل.</p>
                ) : null}
                {routeOriginId && !candidateLoading && candidateProducts.length === 0 ? (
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
                        <strong>المسار {route.chain_sequence_no ?? route.attempt_no} من 3 · {route.direction === "origin" ? "إحالة من متجرك" : route.direction === "recipient" ? "إحالة واردة" : "متابعة سلسلة متجرك"}</strong>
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
                  <article><span>هامش الوحدة</span><strong>{money((Number(scenarioPrice)||0)*100-(Number(scenarioCost)||0)*100)}</strong></article>
                  <article><span>نسبة الهامش</span><strong>{(Number(scenarioPrice)>0?((Number(scenarioPrice)-Number(scenarioCost))/Number(scenarioPrice))*100:0).toLocaleString("ar-EG",{maximumFractionDigits:1})}%</strong></article>
                  <article><span>فجوة المخزون</span><strong>{Math.max(0,Math.floor(Number(scenarioDemand)||0)-Math.floor(Number(scenarioStock)||0)).toLocaleString("ar-EG")}</strong></article>
                  <article><span>الإيراد المحتمل للمخزون</span><strong>{money(Math.min(Math.max(0,Math.floor(Number(scenarioStock)||0)),Math.max(0,Math.floor(Number(scenarioDemand)||0)))*Math.max(0,Number(scenarioPrice)||0)*100)}</strong></article>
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
                        سعر البيع بالجنيه
                        <input
                          name="price"
                          type="number"
                          required
                          min="0.01"
                          max="100000000"
                          step="0.01"
                          placeholder="250"
                        />
                      </label>
                    </div>
                    <p className="sw-form-hint">السعر الذي تدخله هو سعر البيع الذي حدّده التاجر، ويظل منفصلًا عن عمولة SWENETR. تُحسب عمولة الشبكة بنسبة 2.5% من قيمة البيع الإجمالية المؤهلة، ويتحملها المشتري كبند مستقل ومعلن ضمن إجمالي المبلغ المستحق عند إتمام الطلب. تُوزّع العمولة وفق القاعدة المعتمدة: 50% للمشروع، و20% لشجرة إحالات التسجيل، و20% لإحالة البيع، و10% لجمعية التجار.</p>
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
                          <small>
                            {p.latest_restock_epoch == null
                              ? "لم يُسجل حدث إعادة تخزين بعد"
                              : `${p.canonical_product_id ? "حقبة المخزون المشتركة للهوية القياسية" : "حقبة المخزون للعروض غير المرتبطة بهوية قياسية"}: ${p.latest_restock_epoch} · آخر حدث: ${p.latest_restock_event_kind === "restock_epoch_started" ? "بدء حقبة بعد نفاد المخزون" : "إضافة كمية"} · ${p.latest_restock_at ? new Date(p.latest_restock_at.replace(" ", "T") + (p.latest_restock_at.endsWith("Z") ? "" : "Z")).toLocaleString("ar-EG") : "وقت غير متاح"}`}
                          </small>
                        </div>
                        <div className="sw-inventory-actions"><b>{formatMinorCurrency(listedPriceMinor(p.price_minor), p.currency, p.currency_minor_digits) ?? "السعر — دقة العملة غير محددة"}</b><label>إضافة كمية<input aria-label={`كمية مخزون إضافية للمنتج ${p.title}`} type="number" min="1" max="1000000" step="1" value={restockQuantities[p.id] ?? ""} disabled={busy || p.status !== "active"} onChange={(event) => setRestockQuantities((items) => ({ ...items, [p.id]: event.target.value }))} /></label><button type="button" disabled={busy || p.status !== "active" || !restockQuantities[p.id]} onClick={() => void replenishProductStock(p.id)}>إضافة للمخزون</button><button type="button" disabled={busy || p.deleted_at != null} onClick={() => setEditingProductId(editingProductId === p.id ? null : p.id)}>{editingProductId === p.id ? "إغلاق التعديل" : "تعديل العرض"}</button><button type="button" className="sw-delete-product" disabled={busy} onClick={() => void removeProduct(p.id, p.title)}>حذف المنتج</button></div>
                        {editingProductId === p.id ? (
                          <form className="sw-form" onSubmit={(event) => void editProduct(event, p.id)}>
                            <label>اسم المنتج<input name="title" required minLength={2} maxLength={100} defaultValue={p.title} /></label>
                            <label>التصنيف<input name="category" required minLength={2} maxLength={120} defaultValue={p.category} /></label>
                            <label>سعر البيع بالجنيه<input name="price" type="number" required min="0.01" max="100000000" step="0.01" defaultValue={(p.price_minor / 100).toFixed(2)} /></label>
                            <label>الوصف<input name="description" maxLength={600} defaultValue={p.description ?? ""} /></label>
                            <p className="sw-form-hint">يؤثر التعديل على العروض والطلبات الجديدة فقط. لا تتغير لقطات الأسعار أو العملات للطلبات السابقة، ولا يمكن تغيير الهوية القياسية أو المخزون من هذا النموذج.</p>
                            <button className="sw-button sw-button-gold" type="submit" disabled={busy}>حفظ التعديلات</button>
                          </form>
                        ) : null}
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
                          {o.customer_name} · {o.quantity} قطعة · {formatMinorCurrency(o.total_minor, o.currency, o.currency_minor_digits) ?? "الإجمالي — دقة العملة غير محددة"}
                        </span>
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
