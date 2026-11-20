import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getOwnerBudgetSurplusLedger, updateOwnerProjectShareException, decideBudgetSurplusCorrectionServer } from "@/lib/api/commerce.functions";
import { formatMinorCurrency } from "@/lib/commerce/format-minor-currency";

export const Route = createFileRoute("/developer")({ component: DeveloperBudgetSurplusPage });

type LedgerResult = Awaited<ReturnType<typeof getOwnerBudgetSurplusLedger>>;
type PageLedgerResult = LedgerResult | { ok: false; message: "تعذر تحميل دفتر الفائض بأمان." };

const ownerModules = [
  {
    id: "identity",
    title: "الهوية والصلاحيات",
    description: "مركز مراجعة الحسابات والأدوار والصلاحيات مع تحقق الخادم.",
    status: "الأساس المعماري — ربط الوظائف قيد التنفيذ",
  },
  {
    id: "commerce",
    title: "التجارة والطلبات",
    description: "نظرة موحّدة على الطلبات والمخزون ومسارات إتمام البيع.",
    status: "سيُعرض بعد ربط مصادر البيانات الفعلية",
  },
  {
    id: "accounting",
    title: "الدفاتر والحسابات",
    description: "دفاتر منفصلة للعمولات والاستحقاقات والتسويات والمراجعة.",
    status: "تطوير تدريجي مع اختبارات المطابقة",
  },
  {
    id: "statistics",
    title: "الإحصائيات والتقارير",
    description: "مؤشرات واتجاهات مبنية على بيانات فعلية قابلة للتدقيق.",
    status: "بانتظار توصيل مصادر القياس",
  },
  {
    id: "agents",
    title: "الوكلاء والرقابة",
    description: "متابعة الوكلاء والتفويضات والموافقات وسجل النشاط.",
    status: "وحدة مستقبلية — لا تعرض بيانات غير متصلة",
  },
  {
    id: "wallets",
    title: "المحافظ والتكاملات",
    description: "مساحة تكامل محايدة لمزودي المحافظ والدفع مستقبلًا.",
    status: "غير مفعّلة — لا توجد تحويلات مالية من هذه الواجهة",
  },
];

function formatBudgetSurplusMinor(amountMinor: number, currency: string, minorDigits: number | null | undefined) {
  return formatMinorCurrency(amountMinor, currency, minorDigits)
    ?? "القيمة غير متاحة — دقة العملة وقت إنشاء القيد غير معروفة";
}

function DeveloperBudgetSurplusPage() {
  const [result, setResult] = useState<PageLedgerResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [projectShareDraft, setProjectShareDraft] = useState<boolean | null>(null);
  const [projectShareReason, setProjectShareReason] = useState("");
  const [projectShareConfirmation, setProjectShareConfirmation] = useState("");
  const [projectShareSaving, setProjectShareSaving] = useState(false);
  const [projectShareFeedback, setProjectShareFeedback] = useState<string | null>(null);
  const [correctionDecisionReasons, setCorrectionDecisionReasons] = useState<Record<string, string>>({});
  const [correctionSavingId, setCorrectionSavingId] = useState<string | null>(null);
  const [correctionFeedback, setCorrectionFeedback] = useState<string | null>(null);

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

  const currentProjectShareEnabled =
    result?.ok === true && result.projectShareException?.enabled === true;
  const canSaveProjectSharePolicy =
    result?.ok === true &&
    result.projectShareException !== null &&
    projectShareDraft !== null &&
    projectShareDraft !== currentProjectShareEnabled &&
    projectShareReason.trim().length >= 10 &&
    projectShareConfirmation.trim() === "تأكيد استثناء حصة المشروع" &&
    !projectShareSaving;

  async function saveProjectSharePolicy() {
    if (!canSaveProjectSharePolicy) return;
    setProjectShareSaving(true);
    setProjectShareFeedback(null);
    try {
      const response = await updateOwnerProjectShareException({
        data: {
          enabled: projectShareDraft as boolean,
          idempotencyKey: crypto.randomUUID(),
          reason: projectShareReason.trim(),
          confirmationPhrase: "تأكيد استثناء حصة المشروع",
        },
      });
      if (!response.ok) {
        setProjectShareFeedback(response.message);
        return;
      }

      const refreshed = await getOwnerBudgetSurplusLedger();
      if (refreshed.ok) {
        setResult(refreshed);
        setProjectShareFeedback(
          response.changed
            ? response.enabled
              ? "تم حفظ تفعيل استثناء حصة المشروع وتسجيله في سجل التدقيق."
              : "تم حفظ تعطيل استثناء حصة المشروع وتسجيله في سجل التدقيق."
            : "الإعداد محفوظ بالفعل بالقيمة المطلوبة؛ لم يُنشأ تغيير مالي.",
        );
      } else {
        setResult({ ok: false, message: "تعذر تحميل دفتر الفائض بأمان." });
        setProjectShareFeedback("تم إرسال الطلب، لكن تعذر إعادة قراءة الحالة المحفوظة. يلزم تحديث الصفحة والتحقق من سجل التدقيق.");
      }
      setProjectShareDraft(null);
      setProjectShareReason("");
      setProjectShareConfirmation("");
    } catch {
      setProjectShareFeedback("تعذر التحقق من نتيجة حفظ الإعداد. راجع سجل التدقيق قبل إعادة المحاولة.");
    } finally {
      setProjectShareSaving(false);
    }
  }

  async function decideCorrection(requestId: string, decision: "approved" | "rejected") {
    const decisionReason = correctionDecisionReasons[requestId]?.trim() ?? "";
    if (decisionReason.length < 10 || correctionSavingId !== null) return;
    setCorrectionSavingId(requestId);
    setCorrectionFeedback(null);
    try {
      const response = await decideBudgetSurplusCorrectionServer({
        data: {
          requestId,
          decision,
          decisionReason,
          idempotencyKey: crypto.randomUUID(),
        },
      });
      if (!response.ok) {
        setCorrectionFeedback(`تعذر تسجيل القرار: ${response.reason}. أعد تحميل الدفتر قبل إعادة المحاولة.`);
        return;
      }
      const refreshed = await getOwnerBudgetSurplusLedger();
      if (!refreshed.ok) {
        setResult({ ok: false, message: "تعذر تحميل دفتر الفائض بأمان." });
        setCorrectionFeedback("تم تسجيل القرار أو استعادته، لكن تعذرت القراءة الراجعة للدفتر. يلزم تحديث الصفحة والتحقق من السجل.");
        return;
      }
      setResult(refreshed);
      setCorrectionDecisionReasons((previous) => ({ ...previous, [requestId]: "" }));
      setCorrectionFeedback(
        response.decision === "approved"
          ? "تم تسجيل موافقة المالك. لم يُنشأ قيد عكسي ولم يتغير الرصيد."
          : "تم تسجيل رفض الطلب. لم يحدث أي تغيير مالي.",
      );
    } catch {
      setCorrectionFeedback("تعذر التحقق من نتيجة القرار. حدّث الدفتر وتحقق من سجل الموافقات قبل إعادة المحاولة.");
    } finally {
      setCorrectionSavingId(null);
    }
  }

  return (
    <main className="sw-page sw-dashboard-page" dir="rtl">
      <header className="sw-nav">
        <a className="sw-brand" href="/">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <a className="sw-nav-cta" href="/">العودة للرئيسية ↗</a>
      </header>

      <section className="sw-dashboard-state" aria-labelledby="owner-center-title">
        <p className="sw-overline">PRIVATE OWNER CONTROL CENTER</p>
        <h1 id="owner-center-title">مركز قيادة <em>المالك</em></h1>
        <p>
          مساحة الإدارة العليا الخاصة بـ SWENETR: صلاحيات المالك، متابعة الأنظمة،
          الدفاتر، الإحصائيات والتكاملات المستقبلية من أساس معماري واحد.
        </p>
        <p>
          تُفحص صلاحية المالك على الخادم؛ لا تمنح هذه الواجهة وحدها أي صلاحية،
          ولا تتجاوز ضوابط سلامة البيانات أو سجل التدقيق.
        </p>
      </section>

      <section className="sw-dashboard-state" aria-labelledby="owner-modules-title">
        <h2 id="owner-modules-title">وحدات مركز القيادة</h2>
        <p>الوحدات غير المتصلة موضّحة بوضوح؛ لن تُعرض بيانات تجريبية على أنها بيانات حقيقية.</p>
        <div className="sw-owner-module-grid">
          <a className="sw-owner-module sw-owner-module-active" href="#budget-surplus">
            <span className="sw-overline">متاحة جزئيًا</span>
            <h3>فائض الميزانية</h3>
            <p>دفتر خاص بالمالك مع تحقق صلاحية الوصول على الخادم.</p>
            <span>فتح الدفتر ←</span>
          </a>
          {ownerModules.map((module) => (
            <article className="sw-owner-module" key={module.id}>
              <span className="sw-overline">وحدة قابلة للتوسّع</span>
              <h3>{module.title}</h3>
              <p>{module.description}</p>
              <small>{module.status}</small>
            </article>
          ))}
        </div>
      </section>

      {!loading && result?.ok === true && result.projectShareException !== null && (
        <section className="sw-dashboard-state" aria-labelledby="project-share-policy-title">
          <p className="sw-overline">OWNER ONLY · POLICY CONTROL</p>
          <h2 id="project-share-policy-title">استثناء حصة المشروع</h2>
          <p>
            هذا الإعداد مخصص لحصة SWENETR البالغة 50% فقط، ولا يغيّر تقسيم العمولة
            ولا يمتد إلى أرصدة العملاء أو التجار أو الإحالات أو الجمعية أو فائض الميزانية.
          </p>
          <p>
            الحالة المحفوظة: <strong>{result.projectShareException.enabled ? "الاستثناء مفعّل" : "الاستثناء غير مفعّل"}</strong>
            {" · "}إصدار السياسة {result.projectShareException.version}
          </p>
          <label className="sw-owner-policy-option">
            <input
              type="checkbox"
              checked={projectShareDraft ?? result.projectShareException.enabled}
              disabled={projectShareSaving}
              aria-describedby="project-share-policy-status"
              onChange={(event) => {
                setProjectShareDraft(event.currentTarget.checked);
                setProjectShareFeedback(null);
              }}
            />
            <span>السماح باستثناء حصة المشروع من قيود طحاوي وSWENETR</span>
          </label>
          <div className="sw-owner-policy-form">
            <label htmlFor="project-share-policy-reason">سبب التغيير (إلزامي، 10 أحرف على الأقل)</label>
            <textarea
              id="project-share-policy-reason"
              value={projectShareReason}
              minLength={10}
              maxLength={500}
              rows={3}
              disabled={projectShareSaving}
              onChange={(event) => setProjectShareReason(event.currentTarget.value)}
              placeholder="اكتب سببًا واضحًا يمكن مراجعته لاحقًا"
            />
            <label htmlFor="project-share-policy-confirmation">اكتب عبارة التأكيد التالية كما هي: تأكيد استثناء حصة المشروع</label>
            <input
              id="project-share-policy-confirmation"
              value={projectShareConfirmation}
              maxLength={100}
              disabled={projectShareSaving}
              onChange={(event) => setProjectShareConfirmation(event.currentTarget.value)}
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="button"
              className="sw-nav-cta"
              disabled={!canSaveProjectSharePolicy}
              onClick={() => void saveProjectSharePolicy()}
            >
              {projectShareSaving ? "جارٍ حفظ الإعداد..." : "حفظ التغيير وتسجيله"}
            </button>
          </div>
          <p id="project-share-policy-status" role="status">
            الحفظ يتطلب صلاحية المالك على الخادم، وسببًا مكتوبًا، وتأكيدًا صريحًا. كل تغيير
            يسجّل في سجل تدقيق غير قابل للتعديل. هذه القيمة تسجّل سياسة المالك فقط؛ لا تغيّر
            حاليًا طريقة احتساب أو تسوية الأموال، ولا تنفّذ تحويلات أو صرفًا، ولا تغيّر حقوق
            بقية المستحقين أو أرصدتهم. أي مسار مالي يعتمد عليها يحتاج تنفيذًا واختبارات مستقلة.
          </p>
          {projectShareFeedback && <p role="status">{projectShareFeedback}</p>}
          <div className="sw-owner-policy-audit" aria-labelledby="project-share-audit-title">
            <h3 id="project-share-audit-title">سجل تدقيق استثناء حصة المشروع</h3>
            {result.projectShareAudit.length === 0 ? (
              <p>لا توجد تغييرات مسجلة على هذا الإعداد حتى الآن.</p>
            ) : (
              <ol className="sw-owner-policy-audit-list">
                {result.projectShareAudit.map((event) => (
                  <li key={event.id}>
                    <p>
                      <strong>{event.action === "enabled" ? "تفعيل الاستثناء" : "تعطيل الاستثناء"}</strong>
                      {" · "}الإصدار {event.previous_version} ← {event.next_version}
                    </p>
                    <p>{event.reason}</p>
                    <small>
                      بواسطة {event.actor_user_id} · <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString("ar-EG")}</time>
                    </small>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      )}

      <section className="sw-dashboard-state" aria-labelledby="owner-security-title">
        <h2 id="owner-security-title">طبقات الحماية</h2>
        <ul>
          <li>التحقق من هوية المالك في الخادم عند كل طلب حساس، مع الرفض الافتراضي عند نقص الإعدادات.</li>
          <li>فصل صلاحيات الاطلاع عن صلاحيات التعديل والتصدير والصرف.</li>
          <li>سجل تدقيق للعمليات الحساسة، مع الحفاظ على قواعد المحاسبة وثبات الاستحقاقات.</li>
          <li>المحافظ الإلكترونية وتدفقات الدفع تظل غير مفعّلة حتى اكتمال الربط والاختبارات والمراجعة القانونية.</li>
        </ul>
      </section>

      <section id="budget-surplus" className="sw-dashboard-state" aria-live="polite" aria-labelledby="budget-surplus-title">
        <p className="sw-overline">OWNER ONLY · PRIVATE LEDGER</p>
        <h2 id="budget-surplus-title">دفتر <em>فائض الميزانية</em></h2>
        <p>بيانات مالية حساسة. الوصول يُتحقق منه على الخادم، ولا تكفي صلاحية الواجهة وحدها.</p>
        <p>
          تنبيه محاسبي: السجل الحالي يعرض القيود المخزنة بوحدات العملة الصغرى؛
          دفتر استحقاقات TAHAWY الدقيق منفصل، ولا يُسمح بالصرف أو التسوية قبل اكتمال
          التحقق من الإحالات ومطابقة القيود.
        </p>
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
                <thead><tr><th>العملة</th><th>دقة العملة</th><th>المصدر</th><th>القيود الأصلية</th><th>الإجمالي الأصلي</th><th>العكس المدقق</th><th>الصافي الفعلي</th></tr></thead>
                <tbody>
                  {result.totals.map((total) => (
                    <tr key={total.currency + ":" + total.currency_minor_digits + ":" + total.bucket_key}>
                      <td>{total.currency}</td><td>{total.currency_minor_digits ?? "غير معروفة"}</td><td>{total.bucket_key}</td><td>{total.entries}</td>
                      <td>{formatBudgetSurplusMinor(total.gross_amount_minor, total.currency, total.currency_minor_digits)}</td>
                      <td>{formatBudgetSurplusMinor(total.verified_reversal_minor, total.currency, total.currency_minor_digits)}</td>
                      <td>{formatBudgetSurplusMinor(total.amount_minor, total.currency, total.currency_minor_digits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h2>طلبات تصحيح فائض الميزانية</h2>
          <p><a href="/correction-operations">فتح مساحة تنفيذ القيود العكسية والتدقيق المستقل (للحسابات المصرح بها فقط)</a></p>
          <p>الموافقة تسجل قرار المالك فقط؛ لا تنشئ قيدًا عكسيًا ولا تغيّر الرصيد. التنفيذ والتدقيق المستقل مرحلتان منفصلتان.</p>
          {correctionFeedback && <p role="status">{correctionFeedback}</p>}
          {result.correctionRequests.length === 0 ? <p>لا توجد طلبات تصحيح.</p> : (
            <div className="sw-owner-policy-audit-list">
              {result.correctionRequests.map((request) => (
                <article key={request.id} className="sw-owner-module">
                  <h3>طلب {request.id}</h3>
                  <p>القيد الأصلي: <code>{request.original_entry_id}</code></p>
                  <p>المبلغ الكامل: {formatBudgetSurplusMinor(request.amount_minor, request.currency, request.currency_minor_digits)}</p>
                  <p>مقدم الطلب: <code>{request.requester_user_id}</code> · الحالة: <strong>{request.status}</strong></p>
                  <p>السبب: {request.reason_code} — {request.reason_text}</p>
                  {request.approval_id && <p>قرار المالك: {request.approval_decision} · <code>{request.approver_user_id}</code> · {request.decision_reason}</p>}
                  {request.correction_entry_id && <p>القيد العكسي: <code>{request.correction_entry_id}</code> · المنفذ: <code>{request.executor_user_id}</code></p>}
                  {request.audit_decision && <p>التدقيق المستقل: <strong>{request.audit_decision}</strong> · المدقق: <code>{request.auditor_user_id}</code> · {request.audit_reason}</p>}
                  {(result.correctionAudits ?? []).filter((audit) => audit.correction_entry_id === request.correction_entry_id).length > 1 && (
                    <details>
                      <summary>سجل إعادة التدقيق</summary>
                      <ol>
                        {(result.correctionAudits ?? [])
                          .filter((audit) => audit.correction_entry_id === request.correction_entry_id)
                          .sort((a, b) => a.audit_sequence - b.audit_sequence)
                          .map((audit) => (
                            <li key={audit.id}>
                              <strong>المراجعة {audit.audit_sequence}: {audit.decision}</strong>
                              {" · "}<code>{audit.auditor_user_id}</code>
                              {" · "}{audit.audit_reason}
                              {" · "}{audit.created_at}
                            </li>
                          ))}
                      </ol>
                    </details>
                  )}
                  {request.status === "pending" && (
                    <div className="sw-owner-policy-form">
                      <label htmlFor={`correction-decision-${request.id}`}>سبب القرار (10 أحرف على الأقل)</label>
                      <textarea
                        id={`correction-decision-${request.id}`}
                        rows={3}
                        minLength={10}
                        maxLength={2000}
                        value={correctionDecisionReasons[request.id] ?? ""}
                        disabled={correctionSavingId !== null}
                        onChange={(event) => setCorrectionDecisionReasons((previous) => ({ ...previous, [request.id]: event.currentTarget.value }))}
                      />
                      <button type="button" className="sw-nav-cta"
                        disabled={(correctionDecisionReasons[request.id]?.trim().length ?? 0) < 10 || correctionSavingId !== null}
                        onClick={() => void decideCorrection(request.id, "approved")}>
                        {correctionSavingId === request.id ? "جارٍ تسجيل القرار..." : "موافقة المالك"}
                      </button>
                      <button type="button" className="sw-nav-cta"
                        disabled={(correctionDecisionReasons[request.id]?.trim().length ?? 0) < 10 || correctionSavingId !== null}
                        onClick={() => void decideCorrection(request.id, "rejected")}>
                        رفض الطلب
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
          <h2>قيود فائض TAHAWY الدقيقة</h2>
          <p>تُعرض القيم كنصوص دقيقة دون تحويلها إلى أرقام عائمة، للحفاظ على كل وحدة طحاوي.</p>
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
                      <td>{formatBudgetSurplusMinor(entry.amount_minor, entry.currency, entry.currency_minor_digits)}</td><td>{entry.reason}</td>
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
