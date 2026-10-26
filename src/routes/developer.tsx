import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getOwnerBudgetSurplusLedger } from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/developer")({ component: DeveloperBudgetSurplusPage });

type LedgerResult = Awaited<ReturnType<typeof getOwnerBudgetSurplusLedger>>;

function formatMinor(amountMinor: number, currency: string) {
  const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
  return new Intl.NumberFormat("ar-EG", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amountMinor / 10 ** digits);
}

function DeveloperBudgetSurplusPage() {
  const [result, setResult] = useState<LedgerResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void getOwnerBudgetSurplusLedger()
      .then((response) => { if (active) setResult(response); })
      .catch(() => {
        if (active) setResult({ ok: false, message: "تعذر تحميل دفتر الفائض بأمان." });
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <main className="sw-page sw-dashboard-page" dir="rtl">
      <header className="sw-nav">
        <a className="sw-brand" href="/">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <a className="sw-nav-cta" href="/">العودة للرئيسية ↗</a>
      </header>
      <section className="sw-dashboard-state" aria-live="polite">
        <p className="sw-overline">PRIVATE DEVELOPER CONTROL</p>
        <h1>دفتر <em>فائض الميزانية</em></h1>
        <p>بيانات مالية حساسة. الوصول يُتحقق منه على الخادم، ولا تكفي صلاحية الواجهة وحدها.</p>
        <p>تنبيه محاسبي: السجل الحالي يعرض القيود المخزنة بوحدات العملة الصغرى؛ تمت إضافة دفتر استحقاقات TAHAWY الدقيق، ويظل تفعيل الصرف والتسوية محظورًا حتى اكتمال تحقق الإحالات ومطابقة كل القيود.</p>
        {loading ? <p role="status">جارٍ التحقق من صلاحية الوصول وتحميل السجل…</p> : null}
        {!loading && result && !result.ok ? (
          <p role="alert">{result.message}</p>
        ) : null}
      </section>
      {!loading && result?.ok ? (
        <section className="sw-dashboard-state" aria-label="Budget Surplus ledger">
          <h2>الإجماليات حسب العملة والمصدر</h2>
          {result.totals.length === 0 ? <p>لا توجد قيود فائض مسجلة حتى الآن.</p> : (
            <div className="sw-table-wrap">
              <table>
                <thead><tr><th>العملة</th><th>المصدر</th><th>عدد القيود</th><th>الإجمالي</th></tr></thead>
                <tbody>
                  {result.totals.map((total) => (
                    <tr key={total.currency + ":" + total.bucket_key}>
                      <td>{total.currency}</td><td>{total.bucket_key}</td><td>{total.entries}</td>
                      <td>{formatMinor(total.amount_minor, total.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h2>قيود فائض TAHAWY الدقيقة</h2>
          <p>تُعرض القيم كنصوص دقيقة دون تحويلها إلى أرقام عائمة أو جمعها داخل SQLite، للحفاظ على كل وحدة طحاوي.</p>
          {result.tahawyEntries.length === 0 ? <p>لا توجد قيود فائض TAHAWY مسجلة حتى الآن.</p> : (
            <div className="sw-table-wrap">
              <table>
                <thead><tr><th>التاريخ</th><th>المكوّن</th><th>المبلغ بالطحاوي</th><th>العملة</th><th>السبب</th><th>معرّف التخصيص</th></tr></thead>
                <tbody>
                  {result.tahawyEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.created_at}</td><td>{entry.component_key}</td>
                      <td><code>{entry.amount_tahawy}</code></td><td>{entry.currency}</td>
                      <td>{entry.reason}</td><td><code>{entry.allocation_id}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h2>سجل القيود التفصيلي</h2>
          {result.entries.length === 0 ? <p>لا توجد قيود ضمن آخر 500 سجل.</p> : (
            <div className="sw-table-wrap">
              <table>
                <thead><tr><th>التاريخ</th><th>المصدر</th><th>المبلغ</th><th>السبب</th><th>معرّف التخصيص</th></tr></thead>
                <tbody>
                  {result.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.created_at}</td><td>{entry.bucket_key}</td>
                      <td>{formatMinor(entry.amount_minor, entry.currency)}</td><td>{entry.reason}</td>
                      <td><code>{entry.allocation_id}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </main>
  );
}
