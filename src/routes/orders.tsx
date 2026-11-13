import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getMyCustomerOrders, logoutAccount } from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/orders")({ component: CustomerOrdersPage });

function money(minor: number, currency: string, digits: number | null) {
  const fractionDigits = digits ?? 2;
  return new Intl.NumberFormat("ar-EG", {
    style: "currency",
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(minor / (10 ** fractionDigits));
}

function statusLabel(status: string) {
  if (status === "pending") return "بانتظار تأكيد التاجر";
  if (status === "accepted") return "تم قبول الطلب";
  if (status === "fulfilled") return "اكتمل الطلب";
  if (status === "cancelled") return "أُلغي الطلب";
  return status;
}

function CustomerOrdersPage() {
  const [orders, setOrders] = useState<Awaited<ReturnType<typeof getMyCustomerOrders>>["orders"]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    void getMyCustomerOrders().then((result) => {
      if (!active) return;
      if (!result.user) {
        window.location.replace("/login?role=customer");
        return;
      }
      if (result.user.role !== "customer") {
        window.location.replace(result.user.role === "merchant" ? "/dashboard" : "/");
        return;
      }
      setOrders(result.orders);
    }).catch(() => {
      if (active) setError("تعذر تحميل سجل الطلبات. حاول تحديث الصفحة.");
    }).finally(() => {
      if (active) setLoading(false);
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
        <nav aria-label="تنقل العميل">
          <a className="sw-nav-cta" href="/">متابعة التسوق</a>
          <button type="button" className="sw-nav-cta" onClick={() => void signOut()} disabled={signingOut}>
            {signingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
          </button>
        </nav>
      </header>
      <section className="sw-section" aria-labelledby="customer-orders-title">
        <p className="sw-overline">CUSTOMER WORKSPACE</p>
        <h1 id="customer-orders-title">طلباتي</h1>
        <p>سجل الطلبات المرتبط بحسابك، مع حالة كل طلب وقيمته وقت إنشائه.</p>
        {loading ? <p role="status">جارٍ تحميل طلباتك...</p> : null}
        {error ? <p role="alert">{error}</p> : null}
        {!loading && !error && orders.length === 0 ? (
          <section className="sw-auth-card">
            <h2>لا توجد طلبات مرتبطة بحسابك حتى الآن</h2>
            <p>عند إتمام طلب وأنت مسجل الدخول بحساب العميل، سيظهر هنا.</p>
            <a className="sw-button sw-button-gold" href="/">استكشف المنتجات</a>
          </section>
        ) : null}
        {!loading && orders.length > 0 ? (
          <div className="sw-dashboard-grid">
            {orders.map((order) => (
              <article className="sw-auth-card" key={order.id}>
                <div className="sw-console-top">
                  <strong>{order.product_title}</strong>
                  <span>{statusLabel(order.status)}</span>
                </div>
                <p>رقم الطلب: <bdi>{order.id}</bdi></p>
                <p><a className="sw-nav-cta" href={`/orders/${encodeURIComponent(order.id)}`}>عرض حركة الطلب</a></p>
                <p>التاجر: {order.merchant_name ?? "غير متاح"}</p>
                <p>الكمية: {order.quantity}</p>
                <p>سعر الوحدة: {money(order.unit_price_minor, order.currency, order.currency_minor_digits)}</p>
                <p>إجمالي الطلب: {money(order.total_minor, order.currency, order.currency_minor_digits)}</p>
                <p>تاريخ الطلب: <time dateTime={order.created_at}>{order.created_at}</time></p>
              </article>
            ))}
          </div>
        ) : null}
      </section>
    </main>
  );
}
