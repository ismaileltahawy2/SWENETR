import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/correction-operations")({
  component: CorrectionOperationsPage,
});

/**
 * Read-only boundary notice. Execution and audit controls are intentionally
 * withheld until the platform can authenticate a dedicated service principal
 * and enforce persisted, revocable owner delegation.
 */
function CorrectionOperationsPage() {
  return (
    <main className="sw-page">
      <section className="sw-panel">
        <h1>عمليات تصحيح فائض الميزانية</h1>
        <p role="status">
          هذه المساحة غير مفعّلة حالياً. واجهات التنفيذ والتدقيق مغلقة حتى إنشاء
          هوية خدمة محاسبية موثقة وتفويض مالك قابل للإلغاء والتحقق.
        </p>
        <p>
          لا تستخدم حساب تاجر أو مدير بديلاً عن هوية المحاسب المنفذ أو المدقق
          المستقل. لا يمكن لهذه الصفحة إنشاء قيد عكسي أو تغيير أي رصيد.
        </p>
        <a href="/developer">العودة إلى مركز المالك</a>
      </section>
    </main>
  );
}
