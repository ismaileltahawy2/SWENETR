import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { listAgentCapabilities, type CapabilityId } from "@/lib/ai/capability-registry";
import {
  getAccount,
  readAiCommerceResource,
  prepareAiSupplierWorkspace,
  listMyAiTaskRuns,
  listMyAiTaskStateEvents,
  getMyAiTaskResult,
  submitAiConversationRead,
} from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/ai")({ component: AiWorkspacePage });

type Account = Awaited<ReturnType<typeof getAccount>>["user"];
type ReadResult = Awaited<ReturnType<typeof readAiCommerceResource>>;
type PrepareResult = Awaited<ReturnType<typeof prepareAiSupplierWorkspace>>;
type WorkspaceResult = ReadResult | PrepareResult;
type TaskHistoryResult = Awaited<ReturnType<typeof listMyAiTaskRuns>>;
type TaskHistory = Extract<TaskHistoryResult, { ok: true }>["tasks"];
type TaskEventsResponse = Awaited<ReturnType<typeof listMyAiTaskStateEvents>>;
type TaskEvents = Extract<TaskEventsResponse, { ok: true }>["events"];
type StoredResultResponse = Awaited<ReturnType<typeof getMyAiTaskResult>>;
type StoredTaskResult = Extract<StoredResultResponse, { ok: true }>;

const TASK_STATE_LABELS: Record<string, string> = {
  queued: "في قائمة الانتظار",
  policy_checked: "اجتازت فحص الصلاحيات",
  dispatched: "أُرسلت للمعالجة",
  awaiting_approval: "بانتظار الموافقة",
  executing: "قيد التنفيذ",
  succeeded: "اكتملت",
  rejected: "مرفوضة",
  failed: "فشلت",
  timed_out: "انتهت مهلتها",
  cancelled: "أُلغيت",
};
const TASK_MODE_LABELS: Record<string, string> = {
  read: "قراءة",
  prepare: "تحضير",
  execute: "تنفيذ",
};
const TASK_REASON_LABELS: Record<string, string> = {
  task_created: "إنشاء المهمة",
  task_policy_authorized: "اجتياز فحص الصلاحيات",
  policy_checked: "تأكيد فحص السياسة",
  adapter_completed: "اكتمال القراءة",
  read_adapter_completed: "اكتمال موائم القراءة",
  read_result_persisted: "حفظ نتيجة القراءة",
  persisted_result_recovery_dispatched: "استعادة المعالجة بعد حفظ النتيجة",
  persisted_result_recovery_succeeded: "تأكيد اكتمال المهمة بعد الاستعادة",
};
const TASK_RESULT_STATUS_LABELS: Record<string, string> = {
  completed: "مكتملة",
  needs_input: "تحتاج بيانات إضافية",
  blocked: "متوقفة لحين حل عائق",
  failed: "فشلت",
};
const ACTION_PRESENTATION: Record<CapabilityId, {
  title: string;
  description: string;
  needsOrderId?: boolean;
}> = {
  "catalog.public.read": {
    title: "استعراض كتالوج المنتجات",
    description: "قراءة العروض العامة المتاحة.",
  },
  "merchants.public.directory.read": {
    title: "استعراض التجار",
    description: "عرض أسماء التجار وعدد منتجاتهم النشطة دون بيانات الاتصال أو الحسابات الخاصة.",
  },
  "platform.public.stats.read": {
    title: "مؤشرات المنصة العامة",
    description: "قراءة مؤشرات إجمالية للحسابات والمنتجات والطلبات دون عرض سجلات الأفراد أو تفاصيل المعاملات.",
  },
  "orders.customer.read-own": {
    title: "متابعة طلباتي",
    description: "قراءة طلبات حساب العميل الحالي فقط.",
  },
  "orders.customer.timeline.read-own": {
    title: "تاريخ طلب محدد",
    description: "عرض أحداث دورة حياة طلب يخص حسابك فقط.",
    needsOrderId: true,
  },
  "orders.merchant.read-own": {
    title: "متابعة طلبات المتجر",
    description: "قراءة طلبات التاجر مع استبعاد بيانات الاتصال الحساسة.",
  },
  "orders.merchant.timeline.read-own": {
    title: "تاريخ طلب محدد",
    description: "عرض أحداث دورة حياة طلب تابع لمتجرك فقط.",
    needsOrderId: true,
  },
  "inventory.merchant.read-own": {
    title: "مراجعة المخزون",
    description: "قراءة مخزون التاجر الحالي دون أي تعديل.",
  },
  "supplier.workspace.prepare": {
    title: "تجهيز مساحة المورد",
    description: "تجهيز عرض لحالة الحساب والمتطلبات؛ دون إنشاء عروض توريد.",
  },
};
const CAPABILITY_MODE_LABELS: Record<string, string> = {
  read: "قراءة فقط",
  prepare: "تحضير دون تنفيذ",
  execute: "تنفيذ",
};
const CAPABILITY_SCOPE_LABELS: Record<string, string> = {
  public: "بيانات عامة",
  same_tenant: "بيانات الحساب نفسه",
};
const TASK_ACTOR_LABELS: Record<string, string> = {
  human: "مستخدم",
  system: "النظام",
  agent: "وكيل ذكي",
};

const FIELD_LABELS: Record<string, string> = {
  registrations: "عدد الحسابات المسجلة", products: "المنتجات النشطة", orders: "إجمالي الطلبات", completed: "الطلبات المكتملة",
  id: "رقم السجل", title: "المنتج", productTitle: "المنتج", productId: "معرف المنتج", displayName: "اسم التاجر", activeProductCount: "عدد المنتجات النشطة", description: "الوصف",
  category: "التصنيف", price_minor: "السعر", priceMinor: "السعر",
  unitPriceMinor: "سعر الوحدة", totalMinor: "الإجمالي", currency: "العملة",
  currency_minor_digits: "دقة العملة", currencyMinorDigits: "دقة العملة",
  stock: "المخزون", availableStock: "المخزون المتاح", quantity: "الكمية", status: "الحالة", created_at: "تاريخ الإضافة",
  createdAt: "تاريخ الإنشاء", merchantName: "التاجر", event_type: "نوع الحدث", eventType: "نوع الحدث",
  "catalog.public.read": "استعراض الكتالوج",
  "merchants.public.directory.read": "استعراض التجار",
  "platform.public.stats.read": "مؤشرات المنصة العامة",
  "orders.customer.read-own": "متابعة طلبات العميل",
  "orders.merchant.read-own": "متابعة طلبات المتجر",
  "inventory.merchant.read-own": "مراجعة المخزون",
  "supplier.workspace.prepare": "تجهيز مساحة المورد",
};

function formatTaskValue(key: string, value: unknown, record: Record<string, unknown>) {
  if ((key === "event_type" || key === "eventType") && typeof value === "string") {
    return ({ created: "تم إنشاء الطلب", accepted: "تم قبول الطلب", fulfilled: "تم إتمام الطلب", cancelled: "تم إلغاء الطلب" } as Record<string, string>)[value] ?? "حدث طلب";
  }
  if (value === null || value === undefined || value === "") return "—";
  if (["price_minor", "priceMinor", "unitPriceMinor", "totalMinor"].includes(key) && typeof value === "number") {
    const currency = typeof record.currency === "string" ? record.currency : "";
    const digitsValue = record.currency_minor_digits ?? record.currencyMinorDigits;
    const digits = typeof digitsValue === "number" ? digitsValue : null;
    return formatAiTaskMinorCurrency(value, currency, digits);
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
      : Array.isArray(value.merchants) ? value.merchants
        : Array.isArray(value.events) ? value.events
        : Array.isArray(data) ? data : null;
  if (!collection && value.stats && typeof value.stats === "object" && !Array.isArray(value.stats)) {
    return [value.stats as Record<string, unknown>];
  }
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
          <h3 style={{ margin: 0, fontSize: 17 }}>{String(record.title ?? record.productTitle ?? record.displayName ?? (record.registrations !== undefined ? "مؤشرات المنصة العامة" : ((record.eventType ?? record.event_type) ? formatTaskValue("eventType", record.eventType ?? record.event_type, record) : "سجل رقم " + (index + 1))))}</h3>
          <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
            {Object.entries(selectAiTaskResultFields(record)).filter(([key]) => key !== "title" && key !== "productTitle" && key !== "description").map(([key, value]) => (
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
  const [selectedTaskEvents, setSelectedTaskEvents] = useState<{ taskId: string; events: TaskEvents } | null>(null);
  const [eventsLoadingTaskId, setEventsLoadingTaskId] = useState<string | null>(null);
  const [selectedTaskResult, setSelectedTaskResult] = useState<StoredTaskResult | null>(null);
  const [resultLoadingTaskId, setResultLoadingTaskId] = useState<string | null>(null);
  const [pendingRequestIds, setPendingRequestIds] = useState<Record<string, string>>({});
  const [timelineOrderId, setTimelineOrderId] = useState("");
  const [conversationMessage, setConversationMessage] = useState("");
  const [conversationResult, setConversationResult] = useState<Awaited<ReturnType<typeof submitAiConversationRead>> | null>(null);
  const conversationRequestRef = useRef<{ message: string; requestId: string; correlationId: string } | null>(null);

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

  async function loadTaskEvents(taskId: string) {
    if (eventsLoadingTaskId) return;
    setEventsLoadingTaskId(taskId);
    setSelectedTaskEvents(null);
    setMessage("");
    try {
      const response = await listMyAiTaskStateEvents({ data: { taskId } });
      if (response.ok) setSelectedTaskEvents({ taskId, events: response.events });
      else setMessage("تعذر استرجاع سجل انتقالات المهمة: " + response.reason);
    } catch {
      setMessage("تعذر استرجاع سجل انتقالات المهمة.");
    } finally {
      setEventsLoadingTaskId(null);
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

  async function runCapability(capability: CapabilityId) {
    if (!account || busy) return;
    setBusy(true);
    setMessage("");
    setResult(null);
    const requestKey = capability === "orders.customer.timeline.read-own" || capability === "orders.merchant.timeline.read-own"
      ? capability + ":" + timelineOrderId.trim()
      : capability;
    const requestId = pendingRequestIds[requestKey] ?? crypto.randomUUID();
    setPendingRequestIds((current) => ({ ...current, [requestKey]: requestId }));
    try {
      const response = capability === "supplier.workspace.prepare"
        ? await prepareAiSupplierWorkspace({ data: { capabilityId: "supplier.workspace.prepare", requestId } })
        : await readAiCommerceResource({ data: { capabilityId: capability, requestId, ...((capability === "orders.customer.timeline.read-own" || capability === "orders.merchant.timeline.read-own") ? { orderId: timelineOrderId.trim() } : {}) } });
      setResult(response);
      if (response.ok || response.reason !== "task_in_progress") {
        setPendingRequestIds((current) => {
          const next = { ...current };
          delete next[requestKey];
          return next;
        });
      }
      if (!response.ok) setMessage(response.reason === "task_in_progress"
        ? "المهمة نفسها ما زالت قيد المعالجة؛ أعد المحاولة بعد قليل."
        : response.reason === "task_expired"
          ? "انتهت صلاحية المهمة غير المكتملة؛ أعد المحاولة لبدء طلب جديد."
          : "لم تُنفّذ المهمة: " + response.reason);
    } catch {
      // Keep the same key after an ambiguous network failure. The next click
      // retries the same logical request instead of creating a duplicate task.
      setMessage("تعذر تأكيد نتيجة الطلب. أعد المحاولة؛ سيُستخدم مفتاح الطلب نفسه.");
    } finally {
      setBusy(false);
      void refreshTaskHistory();
    }
  }

  async function sendConversationMessage() {
    if (!account || busy || !conversationMessage.trim()) return;
    const messageText = conversationMessage.trim();
    setBusy(true);
    setMessage("");
    setConversationResult(null);
    if (!conversationRequestRef.current || conversationRequestRef.current.message !== messageText) {
      conversationRequestRef.current = {
        message: messageText,
        requestId: crypto.randomUUID(),
        correlationId: crypto.randomUUID(),
      };
    }
    const request = conversationRequestRef.current;
    try {
      const response = await submitAiConversationRead({
        data: {
          request: {
            message: request.message,
            locale: "ar",
            requestId: request.requestId,
            correlationId: request.correlationId,
          },
        },
      });
      setConversationResult(response);
      if (response.ok) {
        conversationRequestRef.current = null;
        setConversationMessage("");
      } else {
        setMessage(response.reason === "rate_limited"
          ? "تم تجاوز حد طلبات المساعد مؤقتًا. انتظر قليلًا ثم أعد المحاولة."
          : "لم تكتمل المحادثة: " + response.reason);
      }
    } catch {
      // Preserve the same request ID after an ambiguous transport failure.
      setMessage("تعذر تأكيد الرد. أعد المحاولة بالنص نفسه لإعادة استخدام مفتاح الطلب ذاته.");
    } finally {
      setBusy(false);
      void refreshTaskHistory();
    }
  }

  const actions = listAgentCapabilities().map((capability) => ({
    id: capability.id,
    title: ACTION_PRESENTATION[capability.id].title,
    description: ACTION_PRESENTATION[capability.id].description,
    needsOrderId: ACTION_PRESENTATION[capability.id].needsOrderId ?? false,
    roles: capability.allowedRoles,
    mode: capability.mode,
    scope: capability.scope,
  }));

  return (
    <main className="sw-page" dir="rtl" style={{ minHeight: "100vh", padding: "32px 20px" }}>
      <section style={{ width: "min(100%, 1000px)", margin: "0 auto", display: "grid", gap: 22 }}>
        <header>
          <p className="sw-overline">SWENETR / AI OPERATIONS</p>
          <h1 style={{ margin: "8px 0" }}>مساعد العمليات الذكي</h1>
          <p style={{ opacity: 0.75 }}>استخدم مهام القراءة والتحضير المتاحة لدور حسابك، مع تسجيل كل مهمة ونتيجتها في سجل التدقيق.</p>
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
            <section style={{ padding: 20, border: "1px solid currentColor", borderRadius: 14, display: "grid", gap: 12 }}>
              <div>
                <h2 style={{ margin: "0 0 6px" }}>محادثة مع وكلاء SWENETR</h2>
                <p style={{ margin: 0, opacity: 0.72 }}>
                  اكتب طلب قراءة بلغة طبيعية. تُراجع النية والصلاحيات على الخادم، وتُوجّه المهمة إلى الوكيل المختص.
                  التفسير الحالي محدود بقواعد عربية وإنجليزية آمنة؛ ربط نموذج لغوي لم يُفعّل بعد.
                </p>
              </div>
              <textarea
                value={conversationMessage}
                onChange={(event) => setConversationMessage(event.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="مثال: اعرض المنتجات المتاحة أو اعرض طلباتي أو راجع مخزوني"
                aria-label="رسالة إلى وكلاء SWENETR"
                style={{ width: "100%", padding: 12, border: "1px solid currentColor", borderRadius: 10, background: "transparent", color: "inherit", resize: "vertical" }}
              />
              <button type="button" className="sw-button sw-button-gold" disabled={busy || !conversationMessage.trim()} onClick={() => void sendConversationMessage()}>
                {busy ? "جارٍ تحليل الطلب وتنفيذه…" : "إرسال"}
              </button>
              {conversationResult ? (
                <div aria-live="polite" style={{ display: "grid", gap: 8, borderTop: "1px solid currentColor", paddingTop: 12 }}>
                  {!conversationResult.ok ? (
                    <p role="alert">تعذر إكمال الطلب: {conversationResult.reason}</p>
                  ) : "status" in conversationResult && conversationResult.status === "needs_input" ? (
                    <p>{conversationResult.message}</p>
                  ) : "answer" in conversationResult && conversationResult.answer ? (
                    <>
                      <strong>{conversationResult.answer.title}</strong>
                      {conversationResult.answer.status === "completed" ? (
                        <>
                          <p style={{ margin: 0 }}>{conversationResult.answer.summary}</p>
                          <TaskResultView data={conversationResult.answer.data} />
                        </>
                      ) : (
                        <p style={{ margin: 0 }}>{conversationResult.answer.message}</p>
                      )}
                      <small style={{ opacity: 0.68 }}>معرّف المهمة: {"taskId" in conversationResult ? conversationResult.taskId : "—"}</small>
                    </>
                  ) : <p>تم استلام الرد، لكن لا توجد نتيجة قابلة للعرض.</p>}
                </div>
              ) : null}
            </section>
            <section style={{ padding: 18, border: "1px solid currentColor", borderRadius: 14 }}>
              <strong>الحساب الحالي:</strong> {account.full_name} · {account.role}
              <p style={{ marginBottom: 0, opacity: 0.7 }}>تُحدد الخوادم الهوية والصلاحيات من جلسة الحساب؛ لا يعتمد التفويض على اختيار الواجهة.</p>
            </section>
            {account.role === "customer" || account.role === "merchant" ? (
              <label style={{ display: "grid", gap: 6 }}>رقم الطلب لعرض سجل أحداثه
                <input value={timelineOrderId} onChange={(event) => setTimelineOrderId(event.target.value)} maxLength={120} placeholder="أدخل رقم الطلب" autoComplete="off" />
              </label>
            ) : null}
            <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 14 }}>
              {actions.filter((action) => action.roles.includes(account.role)).map((action) => (
                <article key={action.id} style={{ padding: 20, border: "1px solid currentColor", borderRadius: 14, display: "grid", gap: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 19 }}>{action.title}</h2>
                  <p style={{ margin: 0, opacity: 0.75 }}>{action.description}</p>
                  <small style={{ opacity: 0.7 }}>{CAPABILITY_MODE_LABELS[action.mode]} · {CAPABILITY_SCOPE_LABELS[action.scope]}</small>
                  <button type="button" className="sw-button sw-button-gold" disabled={busy || (action.needsOrderId && !timelineOrderId.trim())} onClick={() => void runCapability(action.id)}>
                    {busy ? "جارٍ معالجة المهمة…" : "بدء المهمة"}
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
                    <span>الحالة: {TASK_STATE_LABELS[task.state] ?? task.state} · النمط: {TASK_MODE_LABELS[task.mode] ?? task.mode}{task.resultStatus ? " · النتيجة: " + (TASK_RESULT_STATUS_LABELS[task.resultStatus] ?? task.resultStatus) : ""}</span>
                    <code style={{ overflowWrap: "anywhere", fontSize: 12 }}>{task.taskId}</code>
                    <small style={{ opacity: 0.7 }}>آخر تحديث: {new Date(task.updatedAt).toLocaleString("ar-EG")}</small>
                    {task.resultStatus ? (
                      <button type="button" className="sw-button" disabled={resultLoadingTaskId !== null} onClick={() => void loadStoredTaskResult(task.taskId)}>
                        {resultLoadingTaskId === task.taskId ? "جارٍ استرجاع النتيجة…" : "عرض النتيجة المحفوظة"}
                      </button>
                    ) : null}
                    <button type="button" className="sw-button" disabled={eventsLoadingTaskId !== null} onClick={() => void loadTaskEvents(task.taskId)}>
                      {eventsLoadingTaskId === task.taskId ? "جارٍ استرجاع سجل الحالات…" : "عرض سجل انتقالات المهمة"}
                    </button>
                    {selectedTaskEvents?.taskId === task.taskId ? (
                      selectedTaskEvents.events.length === 0 ? <p>لا توجد انتقالات مسجلة لهذه المهمة.</p> : (
                        <ol style={{ margin: 0, paddingInlineStart: 22, display: "grid", gap: 8 }}>
                          {selectedTaskEvents.events.map((event) => (
                            <li key={event.version}>
                              <strong>{event.fromState ? (TASK_STATE_LABELS[event.fromState] ?? event.fromState) + " ← " : ""}{TASK_STATE_LABELS[event.toState] ?? event.toState}</strong>
                              <span> · {TASK_REASON_LABELS[event.reasonCode] ?? event.reasonCode} · {TASK_ACTOR_LABELS[event.actorKind] ?? event.actorKind}</span>
                              <small style={{ display: "block", opacity: 0.68 }}>{new Date(event.occurredAt).toLocaleString("ar-EG")}</small>
                            </li>
                          ))}
                        </ol>
                      )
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
            <p style={{ margin: 0, opacity: 0.7 }}>الحالة: {(TASK_RESULT_STATUS_LABELS[selectedTaskResult.status] ?? selectedTaskResult.status)} · وقت الحفظ: {new Date(selectedTaskResult.producedAt).toLocaleString("ar-EG")}</p>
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
