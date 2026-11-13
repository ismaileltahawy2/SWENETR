import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  getAccount,
  readAiCommerceResource,
  prepareAiSupplierWorkspace,
  listMyAiTaskRuns,
  getMyAiTaskResult,
} from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/ai")({ component: AiWorkspacePage });

type Account = Awaited<ReturnType<typeof getAccount>>["user"];
type ReadResult = Awaited<ReturnType<typeof readAiCommerceResource>>;
type PrepareResult = Awaited<ReturnType<typeof prepareAiSupplierWorkspace>>;
type WorkspaceResult = ReadResult | PrepareResult;
type TaskHistoryResult = Awaited<ReturnType<typeof listMyAiTaskRuns>>;
type TaskHistory = Extract<TaskHistoryResult, { ok: true }>["tasks"];
type StoredResultResponse = Awaited<ReturnType<typeof getMyAiTaskResult>>;
type StoredTaskResult = Extract<StoredResultResponse, { ok: true }>;

const FIELD_LABELS: Record<string, string> = {
  id: "رقم السجل", title: "المنتج", productTitle: "المنتج", description: "الوصف",
  category: "التصنيف", price_minor: "السعر", priceMinor: "السعر",
  unitPriceMinor: "سعر الوحدة", totalMinor: "الإجمالي", currency: "العملة",
  currency_minor_digits: "دقة العملة", currencyMinorDigits: "دقة العملة",
  stock: "المخزون", quantity: "الكمية", status: "الحالة", created_at: "تاريخ الإضافة",
  createdAt: "تاريخ الإنشاء", merchantName: "التاجر",
  "catalog.public.read": "استعراض الكتالوج",
  "orders.customer.read-own": "متابعة طلبات العميل",
  "orders.merchant.read-own": "متابعة طلبات المتجر",
  "inventory.merchant.read-own": "مراجعة المخزون",
  "supplier.workspace.prepare": "تجهيز مساحة المورد",
};

function formatTaskValue(key: string, value: unknown, record: Record<string, unknown>) {
  if (value === null || value === undefined || value === "") return "—";
  if (["price_minor", "priceMinor", "unitPriceMinor", "totalMinor"].includes(key) && typeof value === "number") {
    const currency = typeof record.currency === "string" ? record.currency : "";
    const digitsValue = record.currency_minor_digits ?? record.currencyMinorDigits;
    const digits = typeof digitsValue === "number" && Number.isInteger(digitsValue) && digitsValue >= 0 && digitsValue <= 6 ? digitsValue : 2;
    const amount = value / (10 ** digits);
    try {
      return currency
        ? new Intl.NumberFormat("ar-EG", { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount)
        : new Intl.NumberFormat("ar-EG", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
    } catch {
      return amount.toFixed(digits) + (currency ? " " + currency : "");
    }
  }
  if (typeof value === "boolean") return value ? "نعم" : "لا";
  if (typeof value === "object") return "تفاصيل إضافية";
  return String(value);
}

function getResultRecords(data: unknown): Record<string, unknown>[] {
  if (!data || typeof data !== "object") return [];
  const value = data as Record<string, unknown>;
  const collection = Array.isArray(value.products) ? value.products
    : Array.isArray(value.orders) ? value.orders
      : Array.isArray(data) ? data : null;
  if (!collection) return [];
  return collection.filter((item): item is Record<string, unknown> =>
    Boolean(item) && typeof item === "object" && !Array.isArray(item));
}

function TaskResultView({ data }: { data: unknown }) {
  const records = getResultRecords(data);
  if (records.length === 0) return <p>اكتملت القراءة، ولا توجد سجلات لعرضها حاليًا.</p>;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <p style={{ margin: 0, opacity: 0.72 }}>عدد السجلات: {records.length}</p>
      {records.map((record, index) => (
        <article key={String(record.id ?? index)} style={{ padding: 16, border: "1px solid currentColor", borderRadius: 12, display: "grid", gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 17 }}>{String(record.title ?? record.productTitle ?? ("سجل رقم " + (index + 1)))}</h3>
          <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
            {Object.entries(record).filter(([key]) => key !== "title" && key !== "productTitle" && key !== "description").map(([key, value]) => (
              <div key={key} style={{ minWidth: 0 }}>
                <dt style={{ fontSize: 12, opacity: 0.68 }}>{FIELD_LABELS[key] ?? key}</dt>
                <dd style={{ margin: 0, overflowWrap: "anywhere" }}>{formatTaskValue(key, value, record)}</dd>
              </div>
            ))}
          </dl>
          {typeof record.description === "string" && record.description ? <p style={{ margin: 0, opacity: 0.8 }}>{record.description}</p> : null}
        </article>
      ))}
    </div>
  );
}

function AiWorkspacePage() {
  const [account, setAccount] = useState<Account>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<WorkspaceResult | null>(null);
  const [taskHistory, setTaskHistory] = useState<TaskHistory>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedTaskResult, setSelectedTaskResult] = useState<StoredTaskResult | null>(null);
  const [resultLoadingTaskId, setResultLoadingTaskId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getAccount().then(({ user }) => {
      if (!active) return;
      setAccount(user);
      setLoading(false);
      if (!user) setMessage("سجّل الدخول لاستخدام مساعد العمليات.");
      else {
        void listMyAiTaskRuns().then((history) => {
          if (active && history.ok) setTaskHistory(history.tasks);
        }).catch(() => { /* Task history remains optional if the ledger is unavailable. */ });
      }
    }).catch(() => {
      if (active) {
        setMessage("تعذر التحقق من جلسة الحساب.");
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, []);

  async function refreshTaskHistory() {
    if (historyLoading) return;
    setHistoryLoading(true);
    try {
      const history = await listMyAiTaskRuns();
      if (history.ok) setTaskHistory(history.tasks);
    } catch {
      setMessage("تعذر تحديث سجل المهام.");
    } finally {
      setHistoryLoading(false);
    }
  }

  async function loadStoredTaskResult(taskId: string) {
    if (resultLoadingTaskId) return;
    setResultLoadingTaskId(taskId);
    setSelectedTaskResult(null);
    setMessage("");
    try {
      const response = await getMyAiTaskResult({ data: { taskId } });
      if (response.ok) setSelectedTaskResult(response);
      else setMessage("تعذر استرجاع النتيجة المحفوظة: " + response.reason);
    } catch {
      setMessage("تعذر استرجاع النتيجة المحفوظة.");
    } finally {
      setResultLoadingTaskId(null);
    }
  }

  async function runCapability(capability: "catalog.public.read" | "orders.customer.read-own" | "orders.merchant.read-own" | "inventory.merchant.read-own" | "supplier.workspace.prepare") {
    if (!account || busy) return;
    setBusy(true);
    setMessage("");
    setResult(null);
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + 5 * 60 * 1000);
    const isPrepare = capability === "supplier.workspace.prepare";
    const resourceType = capability === "catalog.public.read"
      ? "public_catalog_product"
      : capability === "orders.customer.read-own"
        ? "customer_order"
        : capability === "orders.merchant.read-own"
          ? "merchant_order"
          : capability === "inventory.merchant.read-own"
            ? "merchant_inventory"
            : "supplier_workspace";
    const resourceId = capability === "catalog.public.read" ? "catalog" : account.id;
    const taskId = crypto.randomUUID();
    const envelope = {
      schemaVersion: 1 as const,
      taskId,
      parentTaskId: null,
      principal: { kind: "human" as const, id: account.id },
      tenantId: account.id,
      intent: capability,
      mode: isPrepare ? "prepare" as const : "read" as const,
      resourceScope: [{ type: resourceType, id: resourceId, tenantId: account.id }],
      capabilityIds: [capability],
      policyVersion: "commerce-ai-v1",
      correlationId: crypto.randomUUID(),
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    try {
      const response = isPrepare
        ? await prepareAiSupplierWorkspace({ data: envelope })
        : await readAiCommerceResource({ data: envelope });
      setResult(response);
      if (!response.ok) setMessage("لم تُنفّذ المهمة: " + response.reason);
    } catch {
      setMessage("تعذر إكمال المهمة. راجع سجل المهمة إذا تم إنشاء سجل لها.");
    } finally {
      setBusy(false);
      await refreshTaskHistory();
    }
  }

  const actions = [
    { id: "catalog.public.read" as const, title: "استعراض كتالوج المنتجات", description: "قراءة العروض العامة المتاحة.", roles: ["customer", "merchant", "supplier"] },
    { id: "orders.customer.read-own" as const, title: "متابعة طلباتي", description: "قراءة طلبات حساب العميل الحالي فقط.", roles: ["customer"] },
    { id: "orders.merchant.read-own" as const, title: "متابعة طلبات المتجر", description: "قراءة طلبات التاجر مع استبعاد بيانات الاتصال الحساسة.", roles: ["merchant"] },
    { id: "inventory.merchant.read-own" as const, title: "مراجعة المخزون", description: "قراءة مخزون التاجر الحالي دون أي تعديل.", roles: ["merchant"] },
    { id: "supplier.workspace.prepare" as const, title: "تجهيز مساحة المورد", description: "تجهيز عرض لحالة الحساب والمتطلبات؛ دون إنشاء عروض توريد.", roles: ["supplier"] },
  ];

  return (
    <main className="sw-page" dir="rtl" style={{ minHeight: "100vh", padding: "32px 20px" }}>
      <section style={{ width: "min(100%, 1000px)", margin: "0 auto", display: "grid", gap: 22 }}>
        <header>
          <p className="sw-overline">SWENETR / AI OPERATIONS</p>
          <h1 style={{ margin: "8px 0" }}>مساعد العمليات الذكي</h1>
          <p style={{ opacity: 0.75 }}>نفّذ مهام القراءة والتحضير المتاحة لدور حسابك، مع تسجيل كل مهمة ونتيجتها في سجل التدقيق.</p>
          <a href="/">العودة إلى SWENETR</a>
        </header>

        {loading ? <p role="status">جارٍ التحقق من الحساب…</p> : null}
        {!loading && !account ? (
          <section className="sw-auth-card">
            <p>{message || "يلزم تسجيل الدخول."}</p>
            <a className="sw-button sw-button-gold" href="/login">تسجيل الدخول</a>
          </section>
        ) : null}

        {account ? (
          <>
            <section style={{ padding: 18, border: "1px solid currentColor", borderRadius: 14 }}>
              <strong>الحساب الحالي:</strong> {account.full_name} · {account.role}
              <p style={{ marginBottom: 0, opacity: 0.7 }}>تُحدد الخوادم الهوية والصلاحيات من جلسة الحساب؛ لا يعتمد التفويض على اختيار الواجهة.</p>
            </section>
            <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 14 }}>
              {actions.filter((action) => action.roles.includes(account.role)).map((action) => (
                <article key={action.id} style={{ padding: 20, border: "1px solid currentColor", borderRadius: 14, display: "grid", gap: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 19 }}>{action.title}</h2>
                  <p style={{ margin: 0, opacity: 0.75 }}>{action.description}</p>
                  <button type="button" className="sw-button sw-button-gold" disabled={busy} onClick={() => void runCapability(action.id)}>
                    {busy ? "جارٍ تنفيذ المهمة…" : "بدء المهمة"}
                  </button>
                </article>
              ))}
            </section>
          </>
        ) : null}

        {account ? (
          <section style={{ padding: 20, border: "1px solid currentColor", borderRadius: 14, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <h2 style={{ margin: 0 }}>سجل مهامي الأخيرة</h2>
              <button type="button" className="sw-button" onClick={() => void refreshTaskHistory()} disabled={historyLoading}>
                {historyLoading ? "جارٍ التحديث…" : "تحديث السجل"}
              </button>
            </div>
            {taskHistory.length === 0 ? <p style={{ margin: 0, opacity: 0.7 }}>لا توجد مهام سابقة مسجلة لهذا الحساب.</p> : (
              <div style={{ display: "grid", gap: 10 }}>
                {taskHistory.map((task) => (
                  <article key={task.taskId} style={{ padding: 12, border: "1px solid currentColor", borderRadius: 10, display: "grid", gap: 5 }}>
                    <strong>{FIELD_LABELS[task.intent] ?? task.intent}</strong>
                    <span>الحالة: {task.state} · النمط: {task.mode}{task.resultStatus ? " · النتيجة: " + task.resultStatus : ""}</span>
                    <code style={{ overflowWrap: "anywhere", fontSize: 12 }}>{task.taskId}</code>
                    <small style={{ opacity: 0.7 }}>آخر تحديث: {new Date(task.updatedAt).toLocaleString("ar-EG")}</small>
                    {task.resultStatus ? (
                      <button type="button" className="sw-button" disabled={resultLoadingTaskId !== null} onClick={() => void loadStoredTaskResult(task.taskId)}>
                        {resultLoadingTaskId === task.taskId ? "جارٍ استرجاع النتيجة…" : "عرض النتيجة المحفوظة"}
                      </button>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {message ? <p role="alert">{message}</p> : null}
        {selectedTaskResult ? (
          <section aria-live="polite" style={{ padding: 20, border: "1px solid currentColor", borderRadius: 14, display: "grid", gap: 10 }}>
            <h2 style={{ margin: 0 }}>النتيجة المحفوظة</h2>
            <p style={{ margin: 0 }}>{selectedTaskResult.summary}</p>
            <p style={{ margin: 0, opacity: 0.7 }}>الحالة: {selectedTaskResult.status} · وقت الحفظ: {new Date(selectedTaskResult.producedAt).toLocaleString("ar-EG")}</p>
            {selectedTaskResult.output !== null ? <TaskResultView data={selectedTaskResult.output} /> : null}
            {selectedTaskResult.warnings.length ? <ul>{selectedTaskResult.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul> : null}
          </section>
        ) : null}
        {result ? (
          <section aria-live="polite" style={{ padding: 20, border: "1px solid currentColor", borderRadius: 14 }}>
            <h2>نتيجة المهمة</h2>
            {result.ok ? (
              <>
                <p>{("replayed" in result && result.replayed)
                  ? "تم استرجاع النتيجة المحفوظة للمهمة نفسها دون إعادة تشغيل القراءة."
                  : "تم تسجيل المهمة بنجاح. رقم المهمة:"}</p>
                <code style={{ overflowWrap: "anywhere" }}>{result.taskId}</code>
                {"workspace" in result ? (
                  <>
                    <p>جاهزية المورد: بيانات الحساب الأساسية فقط.</p>
                    <ul>{result.workspace.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>
                  </>
                ) : (
                  <TaskResultView data={result.data} />
                )}
              </>
            ) : <p>لم تكتمل المهمة: {result.reason}</p>}
          </section>
        ) : null}
        <p style={{ fontSize: 13, opacity: 0.68 }}>هذه النسخة تتيح القراءة والتحضير فقط. لا يوجد تنفيذ مالي أو تجاري أو تعديل للبيانات عبر المساعد.</p>
      </section>
    </main>
  );
}
