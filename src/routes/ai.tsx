import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  getAccount,
  readAiCommerceResource,
  prepareAiSupplierWorkspace,
} from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/ai")({ component: AiWorkspacePage });

type Account = Awaited<ReturnType<typeof getAccount>>["user"];
type ReadResult = Awaited<ReturnType<typeof readAiCommerceResource>>;
type PrepareResult = Awaited<ReturnType<typeof prepareAiSupplierWorkspace>>;
type WorkspaceResult = ReadResult | PrepareResult;

function AiWorkspacePage() {
  const [account, setAccount] = useState<Account>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<WorkspaceResult | null>(null);

  useEffect(() => {
    let active = true;
    void getAccount().then(({ user }) => {
      if (!active) return;
      setAccount(user);
      setLoading(false);
      if (!user) setMessage("سجّل الدخول لاستخدام مساعد العمليات.");
    }).catch(() => {
      if (active) {
        setMessage("تعذر التحقق من جلسة الحساب.");
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, []);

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

        {message ? <p role="alert">{message}</p> : null}
        {result ? (
          <section aria-live="polite" style={{ padding: 20, border: "1px solid currentColor", borderRadius: 14 }}>
            <h2>نتيجة المهمة</h2>
            {result.ok ? (
              <>
                <p>تم تسجيل المهمة بنجاح. رقم المهمة:</p>
                <code style={{ overflowWrap: "anywhere" }}>{result.taskId}</code>
                {"workspace" in result ? (
                  <>
                    <p>جاهزية المورد: بيانات الحساب الأساسية فقط.</p>
                    <ul>{result.workspace.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>
                  </>
                ) : (
                  <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 520, overflow: "auto" }}>{JSON.stringify(result.data, null, 2)}</pre>
                )}
                <a href={"/admin/ai-tasks/" + result.taskId}>فتح سجل التدقيق</a>
              </>
            ) : <p>لم تكتمل المهمة: {result.reason}</p>}
          </section>
        ) : null}
        <p style={{ fontSize: 13, opacity: 0.68 }}>هذه النسخة تتيح القراءة والتحضير فقط. لا يوجد تنفيذ مالي أو تجاري أو تعديل للبيانات عبر المساعد.</p>
      </section>
    </main>
  );
}
