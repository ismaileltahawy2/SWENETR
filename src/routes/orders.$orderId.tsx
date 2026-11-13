import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getMyCustomerOrderTimeline, logoutAccount } from "@/lib/api/commerce.functions";
import { workspacePathForRole } from "@/lib/auth/workspace-routing";

export const Route = createFileRoute("/orders/$orderId")({ component: CustomerOrderDetailPage });

function eventLabel(type: string) {
  if (type === "created") return "تم تسجيل الطلب";
  if (type === "accepted") return "أكد التاجر قبول الطلب";
  if (type === "fulfilled") return "تم تأكيد اكتمال الطلب";
  if (type === "cancelled") return "تم إلغاء الطلب";
  return "تحديث الطلب";
}

function CustomerOrderDetailPage() {
  const { orderId } = Route.useParams();
  const [events, setEvents] = useState<Awaited<ReturnType<typeof getMyCustomerOrderTimeline>>["events"]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setEvents([]);
    void getMyCustomerOrderTimeline({ data: { orderId } }).then((result) => {
      if (!active) return;
      if (!result.user) {
        window.location.replace("/login?role=customer");
        return;
      }
      if (result.user.role !== "customer") {
        window.location.replace(workspacePathForRole(result.user.role));
        return;
      }
      setEvents(result.events);
    }).catch(() => {
      if (active) setError("تعذر تحميل سجل حركة الطلب. حاول تحديث الصفحة.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [orderId]);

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
          <a className="sw-nav-cta" href="/orders">كل طلباتي</a>
          <button type="button" className="sw-nav-cta" onClick={() => void signOut()} disabled={signingOut}>
            {signingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
          </button>
        </nav>
      </header>
      <section className="sw-section" aria-labelledby="order-timeline-title">
        <p className="sw-overline">ORDER ACTIVITY</p>
        <h1 id="order-timeline-title">حركة الطلب</h1>
        <p>رقم الطلب: <bdi>{orderId}</bdi></p>
        {loading ? <p role="status">جارٍ تحميل سجل الحركة...</p> : null}
        {error ? <p role="alert">{error}</p> : null}
        {!loading && !error && events.length === 0 ? (
          <section className="sw-auth-card">
            <h2>لا توجد أحداث ظاهرة لهذا الطلب</h2>
            <p>قد يكون رقم الطلب غير صحيح أو لا ينتمي إلى حسابك.</p>
            <a className="sw-button sw-button-gold" href="/orders">العودة إلى طلباتي</a>
          </section>
        ) : null}
        {!loading && !error && events.length > 0 ? (
          <ol className="sw-dashboard-grid" aria-label="التسلسل الزمني للطلب">
            {events.map((event) => (
              <li className="sw-auth-card" key={event.id}>
                <strong>{eventLabel(event.event_type)}</strong>
                <time dateTime={event.created_at}>{event.created_at}</time>
              </li>
            ))}
          </ol>
        ) : null}
      </section>
    </main>
  );
}
