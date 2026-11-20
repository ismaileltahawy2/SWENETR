import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  auditBudgetSurplusCorrectionServer,
  executeBudgetSurplusCorrectionServer,
  getBudgetSurplusCorrectionWorklist,
} from "@/lib/api/commerce.functions";
import { formatMinorCurrency } from "@/lib/commerce/format-minor-currency";

export const Route = createFileRoute("/correction-operations")({
  component: CorrectionOperationsPage,
});

type Worklist = Awaited<ReturnType<typeof getBudgetSurplusCorrectionWorklist>>;

function CorrectionOperationsPage() {
  const [worklist, setWorklist] = useState<Worklist | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [auditReasons, setAuditReasons] = useState<Record<string, string>>({});
  const retryKeys = useRef(new Map<string, string>());

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setWorklist(await getBudgetSurplusCorrectionWorklist());
    } catch {
      setWorklist({ ok: false, message: "تعذر تحميل قائمة عمليات التصحيح بأمان." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  function idempotencyKey(operation: string, id: string) {
    const key = operation + ":" + id;
    let value = retryKeys.current.get(key);
    if (!value) {
      value = crypto.randomUUID();
      retryKeys.current.set(key, value);
    }
    return value;
  }

  async function execute(requestId: string) {
    const key = idempotencyKey("execute", requestId);
    setBusyId(requestId);
    setMessage("");
    try {
      const result = await executeBudgetSurplusCorrectionServer({
        data: { requestId, idempotencyKey: key },
      });
      if (!result.ok) {
        setMessage("لم يتم تأكيد إنشاء القيد العكسي: " + result.reason);
        return;
      }
      retryKeys.current.delete("execute:" + requestId);
      setMessage(result.repeated ? "تم التحقق من تنفيذ سابق مطابق." : "تم إنشاء القيد العكسي. الرصيد لم يتغير بعد؛ ينتظر التدقيق المستقل.");
      await refresh();
    } catch {
      setMessage("تعذر تأكيد نتيجة التنفيذ. أعد المحاولة بنفس العملية؛ سيُستخدم مفتاح التكرار نفسه.");
    } finally {
      setBusyId(null);
    }
  }

  async function audit(correctionEntryId: string, decision: "verified" | "exception") {
    const reason = auditReasons[correctionEntryId]?.trim() ?? "";
    if (reason.length < 10) {
      setMessage("اكتب سبب التدقيق في 10 أحرف على الأقل.");
      return;
    }
    const key = idempotencyKey("audit:" + decision, correctionEntryId);
    setBusyId(correctionEntryId);
    setMessage("");
    try {
      const result = await auditBudgetSurplusCorrectionServer({
        data: {
          correctionEntryId,
          decision,
          auditReason: reason,
          idempotencyKey: key,
        },
      });
      if (!result.ok) {
        setMessage("لم يتم تأكيد التدقيق: " + result.reason);
        return;
      }
      retryKeys.current.delete("audit:" + decision + ":" + correctionEntryId);
      setMessage(decision === "verified"
        ? "تم تسجيل التدقيق المستقل؛ أصبح القيد العكسي مؤثراً في الرصيد الفعلي."
        : "تم تسجيل استثناء التدقيق؛ بقي القيد الأصلي مؤثراً، ويمكن إعادة التدقيق لاحقاً.");
      setAuditReasons((previous) => ({ ...previous, [correctionEntryId]: "" }));
      await refresh();
    } catch {
      setMessage("تعذر تأكيد نتيجة التدقيق. أعد المحاولة؛ سيُستخدم مفتاح التكرار نفسه.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="sw-page">
      <section className="sw-panel">
        <h1>عمليات تصحيح فائض الميزانية</h1>
        <p>هذه المساحة غير مفعّلة حالياً. واجهات التنفيذ والتدقيق مغلقة حتى إنشاء هوية خدمة محاسبية موثقة وتفويض قابل للإلغاء؛ لا تستخدم حساب تاجر أو مدير بديلاً عنها.</p>
        {message && <p role="status">{message}</p>}
        {loading && <p>جارٍ تحميل قائمة العمليات...</p>}
        {!loading && worklist?.ok === false && <p role="alert">{worklist.message}</p>}
        {!loading && worklist?.ok === true && (
          <>
            <p>الدور الحالي: <strong>{worklist.role === "executor" ? "المحاسب المنفذ" : "المدقق المستقل"}</strong></p>
            {worklist.items.length === 0 ? (
              <p>لا توجد عمليات مستحقة لهذا الدور حالياً.</p>
            ) : (
              <div className="sw-owner-policy-audit-list">
                {worklist.items.map((item) => (
                  <article className="sw-owner-module" key={item.request_id}>
                    <h2>طلب {item.request_id}</h2>
                    <p>القيد الأصلي: <code>{item.original_entry_id}</code></p>
                    <p>المبلغ الكامل: {formatMinorCurrency(item.amount_minor, item.currency, item.currency_minor_digits) ?? (item.amount_minor + " وحدة صغرى (" + item.currency + ")")}</p>
                    <p>مقدم الطلب: <code>{item.requester_user_id}</code> · المعتمد: <code>{item.approver_user_id ?? "—"}</code></p>
                    <p>السبب: {item.reason_code} — {item.reason_text}</p>
                    {worklist.role === "executor" && !item.correction_entry_id && (
                      <button type="button" className="sw-nav-cta"
                        disabled={busyId !== null}
                        onClick={() => void execute(item.request_id)}>
                        {busyId === item.request_id ? "جارٍ إنشاء القيد..." : "تنفيذ القيد العكسي المعتمد"}
                      </button>
                    )}
                    {worklist.role === "auditor" && item.correction_entry_id && (
                      <>
                        <p>القيد العكسي: <code>{item.correction_entry_id}</code> · المنفذ: <code>{item.executor_user_id}</code></p>
                        <p>آخر تدقيق: {item.audit_decision ?? "لم يُدقق بعد"}{item.audit_sequence ? " · المراجعة رقم " + item.audit_sequence : ""}</p>
                        <label htmlFor={"audit-reason-" + item.request_id}>سبب التدقيق أو إعادة التدقيق</label>
                        <textarea
                          id={"audit-reason-" + item.request_id}
                          rows={3}
                          minLength={10}
                          maxLength={2000}
                          value={auditReasons[item.correction_entry_id] ?? ""}
                          disabled={busyId !== null}
                          onChange={(event) => setAuditReasons((previous) => ({
                            ...previous,
                            [item.correction_entry_id as string]: event.currentTarget.value,
                          }))}
                        />
                        <button type="button" className="sw-nav-cta"
                          disabled={busyId !== null || (auditReasons[item.correction_entry_id]?.trim().length ?? 0) < 10}
                          onClick={() => void audit(item.correction_entry_id as string, "verified")}>
                          اعتماد نتيجة التدقيق
                        </button>
                        <button type="button" className="sw-nav-cta"
                          disabled={busyId !== null || (auditReasons[item.correction_entry_id]?.trim().length ?? 0) < 10}
                          onClick={() => void audit(item.correction_entry_id as string, "exception")}>
                          تسجيل استثناء وإبقاء الرصيد الأصلي
                        </button>
                      </>
                    )}
                  </article>
                ))}
              </div>
            )}
          </>
        )}
        <button type="button" className="sw-nav-cta" disabled={busyId !== null || loading} onClick={() => void refresh()}>
          تحديث قائمة العمليات
        </button>
      </section>
    </main>
  );
}
