import { createFileRoute } from "@tanstack/react-router";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  createProduct,
  deleteMerchantProduct,
  getMerchantDashboard,
  logoutAccount,
  updateOrderStatus,
} from "@/lib/api/commerce.functions";
export const Route = createFileRoute("/dashboard")({ component: DashboardPage });
const CATEGORY_LABELS_EN: Record<string, string> = {
  "ملابس وأزياء": "Clothing & Fashion",
  "إلكترونيات": "Electronics",
  "أجهزة كهربائية ومنزلية": "Home Appliances",
  "أثاث وديكور": "Furniture & Decor",
  "المنزل والمطبخ": "Home & Kitchen",
  "صحة وجمال وعناية شخصية": "Health, Beauty & Personal Care",
  "الأطفال والألعاب": "Kids & Toys",
  "رياضة ولياقة": "Sports & Fitness",
  "سيارات ومركبات": "Cars & Vehicles",
  "معدات صناعية وتجارية": "Industrial & Commercial Equipment",
  "مواد بناء وتشطيب": "Building & Finishing Materials",
  "زراعة وحدائق": "Agriculture & Gardening",
  "أغذية ومشروبات": "Food & Beverages",
  "مكتبات ومدارس ومكاتب": "Books, School & Office Supplies",
  "مجوهرات وساعات": "Jewelry & Watches",
  "حيوانات أليفة": "Pet Supplies",
  "مستلزمات أعمال وتغليف": "Business & Packaging Supplies",
  "طاقة وكهرباء": "Energy & Electrical",
  "خدمات ومنتجات رقمية": "Digital Products & Services",
  "مستلزمات سفر ومناسبات": "Travel & Events",
  "فنون وترفيه وهوايات": "Arts, Entertainment & Hobbies",
  "تحف ومقتنيات ومجموعات": "Antiques & Collectibles",
  "أدوات وعدد وخردوات": "Tools & Hardware",
  "هدايا وبطاقات وباقات": "Gifts, Cards & Bundles",
  "مستلزمات دينية واحتفالية": "Religious & Celebration Supplies",
  "رجالي": "Men's",
  "حريمي": "Women's",
  "أطفال ورضع": "Kids & Babies",
  "موبايلات": "Mobile Phones",
  "تابلت": "Tablets",
  "لاب توب": "Laptops",
  "تلاجات وفريزرات": "Refrigerators & Freezers",
  "سخانات مياه": "Water Heaters",
  "شاشات وتليفزيونات": "TVs & Displays",
  "أخرى / صنف جديد": "Other / New Category",
};
function categoryLabel(value: string, language: string) {
  if (language !== "en") return value;
  return value.split(" / ").map((part) => CATEGORY_LABELS_EN[part] || part).join(" / ");
}
function money(minor: number, currency = "EGP", locale = "ar-EG") {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}
function DashboardPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getMerchantDashboard>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [language, setLanguage] = useState<"ar" | "en">("ar");
  const t = useCallback((ar: string, en: string) => language === "en" ? en : ar, [language]);
  useEffect(() => {
    try {
      setLanguage(window.localStorage.getItem("swenetr-language") === "en" ? "en" : "ar");
    } catch {
      setLanguage("ar");
    }
  }, []);
  const [scenarioPrice, setScenarioPrice] = useState("500");
  const [scenarioCost, setScenarioCost] = useState("320");
  const [scenarioStock, setScenarioStock] = useState("12");
  const [scenarioDemand, setScenarioDemand] = useState("20");
  const [categoryMain, setCategoryMain] = useState<string>(PRODUCT_CATEGORIES[0].name);
  const [categorySub, setCategorySub] = useState<string>(PRODUCT_CATEGORIES[0].subs[0]);
  const [customCategory, setCustomCategory] = useState(false);
  const hasLoadedData = useRef(false);
  const refresh = useCallback(async function refreshDashboard() {
    try {
      const d = await getMerchantDashboard();
      hasLoadedData.current = true;
      setData(d);
      setLoadError(false);
      if (!d.user) window.location.replace("/login");
      else if (d.user.role !== "merchant") window.location.replace("/");
    } catch {
      if (!hasLoadedData.current) setLoadError(true);
      setMessage(t("تعذر الاتصال ببيانات مساحة العمل. لم نعرض لوحة فارغة على أنها بيانات حسابك.", "Could not connect to workspace data. We did not present an empty dashboard as your account data."));
    } finally {
      setInitialLoading(false);
    }
  }, [t]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function addProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    const f = new FormData(el);
    const price = Number(f.get("price") || 0);
    const stock = Number(f.get("stock") || 0);
    setMessage("");
    if (!Number.isFinite(price) || price < 0.01 || price > 100000000) {
      setMessage(t("السعر يجب أن يكون أكبر من صفر ولا يتجاوز 100,000,000 جنيه.", "Price must be greater than zero and no more than EGP 100,000,000."));
      return;
    }
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) {
      setMessage(t("المخزون يجب أن يكون عددًا صحيحًا من صفر إلى 1,000,000.", "Stock must be a whole number from 0 to 1,000,000."));
      return;
    }
    setBusy(true);
    try {
      const r = await createProduct({
        data: {
          title: String(f.get("title") || ""),
          description: String(f.get("description") || ""),
          category: customCategory ? ("أخرى / صنف جديد / " + String(f.get("customCategory") || "").trim()).slice(0, 120) : String(f.get("category") || ""),
          price,
          stock,
        },
      });
      if (r.ok) {
        setMessage(t("تمت إضافة المنتج بنجاح.", "Product added successfully."));
        el.reset();
        await refresh();
      } else setMessage(r.message);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t("تعذر إضافة المنتج.", "Could not add product."));
    } finally {
      setBusy(false);
    }
  }
  async function removeProduct(id: string, title: string) {
    if (!window.confirm(t(`هل تريد حذف «${title}» من قائمة منتجات متجرك؟`, `Delete “${title}” from your store products?`))) return;
    setBusy(true);
    setMessage("");
    try {
      const r = await deleteMerchantProduct({ data: { productId: id } });
      setMessage(r.ok ? t("تم حذف المنتج من متجرك وإخفاؤه من واجهة العرض.", "Product removed from your store and hidden from public view.") : r.message);
      if (r.ok) await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t("تعذر حذف المنتج.", "Could not delete product."));
    } finally {
      setBusy(false);
    }
  }
  async function status(id: string, status: "accepted" | "fulfilled" | "cancelled") {
    setBusy(true);
    try {
      const r = await updateOrderStatus({ data: { orderId: id, status } });
      setMessage(r.ok ? t("تم تحديث حالة الطلب.", "Order status updated.") : r.message);
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t("تعذر تحديث الطلب.", "Could not update order."));
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    await logoutAccount();
    window.location.assign("/login");
  }
  const user = data?.user;
  if (initialLoading && !data)
    return (
      <main className="sw-page sw-dashboard-page" dir={language === "ar" ? "rtl" : "ltr"}>
        <header className="sw-nav">
          <a className="sw-brand" href="/">
            <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
          </a>
          <a className="sw-nav-cta" href="/">
            {t("العودة للرئيسية ↗", "Back to home ↗")}
          </a>
        </header>
        <section className="sw-dashboard-state" role="status" aria-live="polite">
          <span className="sw-console-live" />
          <p className="sw-overline">SECURE WORKSPACE</p>
          <h1>
            {t("جارٍ تجهيز", "Preparing")} <em>{t("مساحة عملك.", "your workspace.")}</em>
          </h1>
          <p>{t("نتحقق من حسابك ونحمّل بياناته قبل عرض المنتجات والطلبات.", "We are verifying your account and loading its data before showing products and orders.")}</p>
        </section>
      </main>
    );
  if (loadError && !data)
    return (
      <main className="sw-page sw-dashboard-page" dir={language === "ar" ? "rtl" : "ltr"}>
        <header className="sw-nav">
          <a className="sw-brand" href="/">
            <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
          </a>
          <a className="sw-nav-cta" href="/">
            {t("العودة للرئيسية ↗", "Back to home ↗")}
          </a>
        </header>
        <section className="sw-dashboard-state" role="alert">
          <p className="sw-overline">WORKSPACE CONNECTION</p>
          <h1>
            {t("تعذر تحميل", "Could not load")} <em>{t("مساحة العمل.", "workspace.")}</em>
          </h1>
          <p>
            {t("تعذر الوصول إلى بيانات الحساب. بياناتك لم تُعرض على أنها فارغة، ولم يتم تغيير أي طلب أو مخزون.", "Account data could not be reached. Your data was not shown as empty, and no orders or inventory were changed.")}
          </p>
          <div className="sw-dashboard-state-actions">
            <button className="sw-button sw-button-gold" onClick={() => void refresh()}>
              {t("إعادة المحاولة ↻", "Retry ↻")}
            </button>
            <a className="sw-button sw-button-quiet" href="/login">
              {t("العودة لتسجيل الدخول", "Back to sign in")}
            </a>
          </div>
        </section>
      </main>
    );
  return (
    <main className="sw-page sw-dashboard-page" dir={language === "ar" ? "rtl" : "ltr"}>
      <header className="sw-nav">
        <a className="sw-brand" href="/">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <nav>
          <a href="/">{t("الرئيسية", "Home")}</a>
          <a href="/dashboard">{t("لوحة التحكم", "Dashboard")}</a>
        </nav>
        <button className="sw-nav-cta" onClick={() => void logout()}>
          {t("تسجيل الخروج ↗", "Sign out ↗")}
        </button>
      </header>
      <div className="sw-dashboard-shell">
        <aside className="sw-dashboard-sidebar">
          <p className="sw-overline">WORKSPACE MENU</p>
          <a className="active" href="#overview">
            ◈ <span>{t("نظرة عامة", "Overview")}</span>
          </a>
          <a href="#product-management">
            ▦ <span>{t("المنتجات", "Products")}</span>
          </a>
          <a href="#inventory">
            ▤ <span>{t("المخزون", "Inventory")}</span>
          </a>
          <a href="#orders">
            ⇄ <span>{t("الطلبات", "Orders")}</span>
          </a>
          <a href="#channels">
            ⌘ <span>{t("قنوات البيع", "Sales channels")}</span>
            <small>{t("قريبًا", "Coming soon")}</small>
          </a>
          <a href="#network">
            ◇ <span>{t("الشبكة", "Network")}</span>
            <small>{t("قريبًا", "Coming soon")}</small>
          </a>
          <a href="#analytics">
            ▥ <span>{t("التحليلات", "Analytics")}</span>
          </a>
          <a href="#assistant">
            ✧ <span>{t("مساعد الأعمال", "Business assistant")}</span>
            <small>{t("قريبًا", "Coming soon")}</small>
          </a>
          <a href="#settings">
            ⚙ <span>{t("الإعدادات", "Settings")}</span>
          </a>
          <div className="sw-sidebar-bottom">
            <span className="sw-console-live" /> {t("إصدار البداية · 01", "Initial release · 01")}
          </div>
        </aside>
        <section className="sw-dashboard-wrap">
          <div className="sw-dashboard-heading" id="overview">
            <div>
              <p className="sw-overline">MERCHANT WORKSPACE / 01</p>
              <h1>
                {t("مساحة", "Your")} <em>{t("عملك.", "workspace.")}</em>
              </h1>
              <p>{t("أهلًا", "Welcome")} {user?.full_name || t("بك", "back")} — {t("كل شيء واضح في مكان واحد.", "everything in one place.")}</p>
              {user?.referral_code && <p className="sw-referral-code">{t("كود الإحالة الخاص بك:", "Your referral code:")} <strong>{user.referral_code}</strong></p>}
            </div>
            <span className="sw-role-pill">
              {user?.role === "merchant" ? t("تاجر", "Merchant") : user?.role === "supplier" ? t("مورد", "Supplier") : t("عميل", "Customer")}
            </span>
          </div>
          {data && user?.role === "merchant" ? (
            <>
              <div className="sw-dashboard-metrics">
                <article>
                  <span>{t("المنتجات", "Products")}</span>
                  <strong>{data.stats.products}</strong>
                  <small>{t("منتجاتك المسجلة", "Your listed products")}</small>
                </article>
                <article>
                  <span>{t("الطلبات", "Orders")}</span>
                  <strong>{data.stats.orders}</strong>
                  <small>{t("إجمالي طلبات متجرك", "Total store orders")}</small>
                </article>
                <article>
                  <span>{t("بانتظار التأكيد", "Pending confirmation")}</span>
                  <strong>{data.stats.pending}</strong>
                  <small>{t("تحتاج إلى مراجعة", "Needs review")}</small>
                </article>
                <article>
                  <span>{t("المبيعات المكتملة", "Completed sales")}</span>
                  <strong>{money(data.stats.salesMinor, "EGP", language === "ar" ? "ar-EG" : "en-EG")}</strong>
                  <small>{t("الطلبات المنفذة فقط", "Fulfilled orders only")}</small>
                </article>
                <article>
                  <span>{t("وحدات المخزون", "Stock units")}</span>
                  <strong>
                    {data.products.reduce((sum, p) => sum + p.stock, 0).toLocaleString(language === "ar" ? "ar-EG" : "en-EG")}
                  </strong>
                  <small>{t("إجمالي مخزون منتجاتك", "Total product inventory")}</small>
                </article>
                <article>
                  <span>{t("قنوات البيع", "Sales channels")}</span>
                  <strong>—</strong>
                  <small>{t("لم يتم ربط قنوات خارجية بعد", "No external channels connected yet")}</small>
                </article>
              </div>
              <section className="sw-dashboard-panel sw-merchant-scenario" id="analytics">
                <div className="sw-scenario-heading"><div><p className="sw-overline">PRIVATE WORKSPACE / DECISION TOOLS</p><h2>{t("حاسبة القرار التجاري", "Business decision calculator")}</h2></div><span className="sw-role-pill">{t("تجربة داخلية", "Internal preview")}</span></div>
                <p className="sw-scenario-note">{t("غيّر الأرقام لمراجعة هامش الوحدة وفجوة المخزون. هذه حسبة إرشادية وليست بيانات مؤكدة من الموردين.", "Change the values to review unit margin and stock gap. This is an indicative calculation, not verified supplier data.")}</p>
                <div className="sw-scenario-fields">
                  <label>{t("سعر البيع بالجنيه", "Selling price (EGP)")}<input type="number" min="0" value={scenarioPrice} onChange={e => setScenarioPrice(e.target.value)} /></label>
                  <label>{t("تكلفة الوحدة", "Unit cost")}<input type="number" min="0" value={scenarioCost} onChange={e => setScenarioCost(e.target.value)} /></label>
                  <label>{t("المخزون الحالي", "Current stock")}<input type="number" min="0" value={scenarioStock} onChange={e => setScenarioStock(e.target.value)} /></label>
                  <label>{t("الطلب المتوقع", "Expected demand")}<input type="number" min="0" value={scenarioDemand} onChange={e => setScenarioDemand(e.target.value)} /></label>
                </div>
                <div className="sw-scenario-readouts" aria-live="polite">
                  <article><span>{t("هامش الوحدة", "Unit margin")}</span><strong>{money((Number(scenarioPrice)||0)*100-(Number(scenarioCost)||0)*100, "EGP", language === "ar" ? "ar-EG" : "en-EG")}</strong></article>
                  <article><span>{t("نسبة الهامش", "Margin rate")}</span><strong>{(Number(scenarioPrice)>0?((Number(scenarioPrice)-Number(scenarioCost))/Number(scenarioPrice))*100:0).toLocaleString(language === "ar" ? "ar-EG" : "en-EG",{maximumFractionDigits:1})}%</strong></article>
                  <article><span>فجوة {t("المخزون", "Stock")}</span><strong>{Math.max(0,Math.floor(Number(scenarioDemand)||0)-Math.floor(Number(scenarioStock)||0)).toLocaleString(language === "ar" ? "ar-EG" : "en-EG")}</strong></article>
                  <article><span>{t("الإيراد المحتمل للمخزون", "Potential inventory revenue")}</span><strong>{money(Math.min(Math.max(0,Math.floor(Number(scenarioStock)||0)),Math.max(0,Math.floor(Number(scenarioDemand)||0)))*Math.max(0,Number(scenarioPrice)||0)*100, "EGP", language === "ar" ? "ar-EG" : "en-EG")}</strong></article>
                </div>
              </section>
              <div className="sw-dashboard-columns">
                <section className="sw-dashboard-panel" id="product-management">
                  <p className="sw-overline">PRODUCT MANAGEMENT</p>
                  <h2>{t("إضافة منتج", "Add product")}</h2>
                  <form className="sw-form" onSubmit={addProduct}>
                    <label>
                      {t("اسم المنتج", "Product name")}
                      <input
                        name="title"
                        required
                        minLength={2}
                        maxLength={100}
                        placeholder={t("مثال: حقيبة سفر", "Example: travel bag")}
                      />
                    </label>
                    <div className="sw-form-two">
                      <label>
                        {t("الصنف الرئيسي", "Main category")}
                        <select value={categoryMain} onChange={(event) => { setCategoryMain(event.target.value); setCategorySub(PRODUCT_CATEGORIES.find((item) => item.name === event.target.value)?.subs[0] || "منتج غير مصنف"); }} disabled={customCategory}>
                          {PRODUCT_CATEGORIES.map((item) => <option key={item.name} value={item.name}>{categoryLabel(item.name, language)}</option>)}
                        </select>
                      </label>
                      <label>
                        {t("الصنف الفرعي", "Subcategory")}
                        <select value={categorySub} onChange={(event) => setCategorySub(event.target.value)} disabled={customCategory}>
                          {(PRODUCT_CATEGORIES.find((item) => item.name === categoryMain)?.subs || []).map((sub) => <option key={sub} value={sub}>{categoryLabel(sub, language)}</option>)}
                        </select>
                      </label>
                      <label>
                        {t("السعر بالجنيه", "Price (EGP)")}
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
                    <input type="hidden" name="category" value={customCategory ? (String(categoryMain === "أخرى / صنف جديد" ? "أخرى / صنف جديد" : categoryMain) + " / " + categorySub).slice(0, 120) : (categoryMain + " / " + categorySub).slice(0, 120)} />
                    <label className="sw-custom-category-toggle"><input type="checkbox" checked={customCategory} onChange={(event) => { setCustomCategory(event.target.checked); if (event.target.checked) { setCategoryMain("أخرى / صنف جديد"); setCategorySub(""); } else { setCategoryMain(PRODUCT_CATEGORIES[0].name); setCategorySub(PRODUCT_CATEGORIES[0].subs[0]); } }} /> {t("المنتج غير موجود في التصنيف؟ أضف صنفًا جديدًا", "Can’t find the category? Add a new one")}</label>
                    {customCategory && <label>{t("اسم الصنف الجديد", "New category name")}<input name="customCategory" required minLength={2} maxLength={50} placeholder={t("اكتب اسم الصنف الجديد", "Enter the new category name")} onChange={(event) => setCategorySub(event.target.value)} /></label>}
                    <div className="sw-form-two">
                      <label>
                        {t("المخزون", "Stock")}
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
                        {t("وصف مختصر", "Short description")}
                        <input name="description" maxLength={600} placeholder={t("تفاصيل المنتج", "Product details")} />
                      </label>
                    </div>
                    <button className="sw-button sw-button-gold sw-submit" disabled={busy}>
                      {busy ? t("جارٍ الحفظ...", "Saving...") : t("حفظ المنتج ↗", "Save product ↗")}
                    </button>
                  </form>
                </section>
                <section className="sw-dashboard-panel" id="inventory">
                  <p className="sw-overline">YOUR INVENTORY</p>
                  <h2>{t("منتجاتي", "My products")}</h2>
                  {data.products.length ? (
                    data.products.map((p) => (
                      <div className="sw-dashboard-list" key={p.id}>
                        <div>
                          <strong>{p.title}</strong>
                          <small>
                            {categoryLabel(p.category, language)} · {t("مخزون", "Stock")}: {p.stock}
                          </small>
                        </div>
                        <div className="sw-inventory-actions"><b>{money(p.price_minor, p.currency, language === "ar" ? "ar-EG" : "en-EG")}</b><button type="button" className="sw-delete-product" disabled={busy} onClick={() => void removeProduct(p.id, p.title)}>{t("حذف المنتج", "Delete product")}</button></div>
                      </div>
                    ))
                  ) : (
                    <p className="sw-empty-small">{t("لم تضف منتجات بعد. أضف أول منتج من النموذج.", "You haven’t added products yet. Add your first product using the form.")}</p>
                  )}
                </section>
              </div>
              <section className="sw-dashboard-panel sw-orders-panel" id="orders">
                <p className="sw-overline">ORDER OPERATIONS</p>
                <h2>{t("الطلبات", "Orders")}</h2>
                {data.orders.length ? (
                  data.orders.map((o) => (
                    <div className="sw-order-row" key={o.id}>
                      <div>
                        <strong>{o.product_title}</strong>
                        <span>
                          {o.customer_name} · {o.quantity} {t("قطعة", "items")} · {money(o.total_minor, o.currency)}
                        </span>
                        <small>
                          #{o.id.slice(0, 8)} · {o.status}
                        </small>
                      </div>
                      <div className="sw-order-actions">
                        {o.status === "pending" && (
                          <button disabled={busy} onClick={() => void status(o.id, "accepted")}>
                            {t("قبول", "Accept")}
                          </button>
                        )}
                        {o.status === "accepted" && (
                          <button disabled={busy} onClick={() => void status(o.id, "fulfilled")}>
                            {t("تم التنفيذ", "Fulfill")}
                          </button>
                        )}
                        {(o.status === "pending" || o.status === "accepted") && (
                          <button
                            className="cancel"
                            disabled={busy}
                            onClick={() => void status(o.id, "cancelled")}
                          >
                            {t("إلغاء", "Cancel")}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="sw-empty-small">
                    {t("ستظهر الطلبات هنا عندما يطلب عميل منتجًا من متجرك.", "Orders will appear here when a customer requests a product from your store.")}
                  </p>
                )}
              </section>
            </>
          ) : (
            <section className="sw-dashboard-panel">
              <p className="sw-overline">WORKSPACE</p>
              <h2>{user?.role === "supplier" ? t("مساحة المورد", "Supplier workspace") : t("مساحة العميل", "Customer workspace")}</h2>
              <p className="sw-body">
                {t("تم تسجيل الدخول بنجاح. أدوات إدارة الموردين والعملاء المتقدمة ستظهر هنا عند تفعيلها ضمن مراحل المشروع.", "You are signed in. Advanced supplier and customer tools will appear here as they are enabled in later project phases.")}
              </p>
              <a className="sw-button sw-button-gold" href="/#catalog">
                {t("استكشاف المنتجات ↗", "Explore products ↗")}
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
