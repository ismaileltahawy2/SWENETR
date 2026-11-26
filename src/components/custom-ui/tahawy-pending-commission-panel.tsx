import type { getMyTahawyAggregationLedgerStatus } from "@/lib/api/tahawy.functions";

type TahawyStatus = Awaited<ReturnType<typeof getMyTahawyAggregationLedgerStatus>>;

export function TahawyPendingCommissionPanel({
  status,
  loading,
  language,
}: {
  status: TahawyStatus | null;
  loading: boolean;
  language: "ar" | "en";
}) {
  const ar = language === "ar";
  const t = (arabic: string, english: string) => ar ? arabic : english;

  return (
    <section className="sw-dashboard-state" aria-labelledby="tahawy-pending-commission-title">
      <h2 id="tahawy-pending-commission-title">
        {t("استحقاقات TAHAWY المعلّقة","Pending TAHAWY commission entitlements")}
      </h2>
      <p>
        {t(
          "هذه استحقاقات دفترية مرتبطة بعمليات البيع، وليست رصيدًا قابلًا للصرف الآن. تظل معلّقة حتى إثبات الاستلام واستكمال المراجعة؛ لا يوجد تحويل عملة أو صرف من هذه الشاشة.",
          "These are ledger entitlements linked to sales, not spendable balance. They remain pending until receipt proof and review are complete; this view does not convert currency or issue payouts.",
        )}
      </p>
      {loading ? (
        <p>{t("جارٍ تحميل استحقاقات TAHAWY…","Loading TAHAWY entitlements…")}</p>
      ) : !status ? (
        <p>{t("تعذر تحميل استحقاقات TAHAWY.","Could not load TAHAWY entitlements.")}</p>
      ) : status.ok === false ? (
        <p>{status.message}</p>
      ) : status.pendingCommissionEntries.length === 0 ? (
        <p>{t("لا توجد استحقاقات عمولة TAHAWY معلّقة لهذا الحساب.","There are no pending TAHAWY commission entitlements for this account.")}</p>
      ) : (
        <>
          <p>
            {t("المطالبة والتحويل غير مفعّلين لهذه القيود.","Claiming and conversion are disabled for these entries.")}
          </p>
          {status.pendingCommissionContexts.length > 0 ? (
            <div className="sw-dashboard-state">
              <strong>{t("الإجمالي المعلّق حسب عملة المصدر","Pending totals by source currency")}</strong>
              {status.pendingCommissionContexts.map((context) => (
                <p key={`${context.sourceCurrency}:${context.sourceMinorDigits}:${context.currencyDefinitionVersionId}`}>
                  <code>{context.pendingTahawyTotal} TAHAWY</code>
                  {" · "}{context.sourceCurrency}
                  {" · "}{t("الدقة ","precision ")}{context.sourceMinorDigits}
                  {" · "}{context.currencyDefinitionVersionId}
                </p>
              ))}
            </div>
          ) : null}
          <div className="sw-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("الطلب","Order")}</th>
                  <th>{t("الحساب والمكوّن","Account / component")}</th>
                  <th>{t("الاستحقاق","Entitlement")}</th>
                  <th>{t("أصل الاحتساب","Source basis")}</th>
                  <th>{t("الحالة","Status")}</th>
                </tr>
              </thead>
              <tbody>
                {status.pendingCommissionEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td><code>{entry.order_id}</code></td>
                    <td>{entry.account_code} · {entry.component}</td>
                    <td><code>{entry.amount_tahawy} TAHAWY</code></td>
                    <td>
                      <code>{entry.source_amount_minor} {entry.source_currency}</code>
                      <small>
                        {t("وحدة صغرى · الدقة ","minor units · precision ")}
                        {entry.source_currency_minor_unit_precision}
                        {" · "}
                        {entry.source_currency_definition_version_id}
                      </small>
                    </td>
                    <td>
                      {t("معلّق — غير قابل للمطالبة","Pending — not claimable")}
                      <small>{entry.status}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
