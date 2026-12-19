import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { approveOwnerBudgetSurplusCorrection, getMyBudgetSurplusCorrectionRequests, getOwnerBudgetSurplusLedger, requestMyBudgetSurplusCorrection } from "@/lib/api/budget-surplus.functions";
import { updateOwnerProjectShareException } from "@/lib/api/owner-policy.functions";
import { getOwnerCommissionLedgerAudit, getOwnerPendingReferralV4CanonicalAudit } from "@/lib/api/commission.functions";
import { prepareOwnerReferralV3Settlement } from "@/lib/api/referral-settlement.functions";
import { approveOwnerTahawyAggregationCompensation, getOwnerTahawyAggregationCompensationQueue } from "@/lib/api/tahawy.functions";
import { getOwnerCurrencyDefinitionStatus, importAndApproveAllIso4217Currencies } from "@/lib/api/product.functions";

export const Route = createFileRoute("/developer")({ component: DeveloperBudgetSurplusPage });

type LedgerResult = Awaited<ReturnType<typeof getOwnerBudgetSurplusLedger>>;
type CommissionLedgerAuditResult = Awaited<ReturnType<typeof getOwnerCommissionLedgerAudit>>;
type PendingReferralV4CanonicalAuditResult = Awaited<ReturnType<typeof getOwnerPendingReferralV4CanonicalAudit>>;
type PageLedgerResult = LedgerResult | { ok: false; message: "تعذر تحميل دفتر الفائض بأمان." };
type MyCorrectionRequestsResult = Awaited<ReturnType<typeof getMyBudgetSurplusCorrectionRequests>>;
type V3SettlementResult = Awaited<ReturnType<typeof prepareOwnerReferralV3Settlement>>;
type TahawyCompensationQueueResult = Awaited<ReturnType<typeof getOwnerTahawyAggregationCompensationQueue>>;
type CurrencyDefinitionStatusState = Awaited<ReturnType<typeof getOwnerCurrencyDefinitionStatus>> | { ok: false; message: string };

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

function DeveloperBudgetSurplusPage() {
  const [result, setResult] = useState<PageLedgerResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [commissionLedgerAudit, setCommissionLedgerAudit] = useState<CommissionLedgerAuditResult | null>(null);
  const [commissionLedgerAuditLoading, setCommissionLedgerAuditLoading] = useState(true);
  const [v4AuditOrderId, setV4AuditOrderId] = useState("");
  const [v4AuditLoading, setV4AuditLoading] = useState(false);
  const [v4AuditResult, setV4AuditResult] = useState<PendingReferralV4CanonicalAuditResult | null>(null);
  const [projectShareDraft, setProjectShareDraft] = useState<boolean | null>(null);
  const [projectShareReason, setProjectShareReason] = useState("");
  const [projectShareConfirmation, setProjectShareConfirmation] = useState("");
  const [projectShareSaving, setProjectShareSaving] = useState(false);
  const [projectShareFeedback, setProjectShareFeedback] = useState<string | null>(null);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionConfirmation, setCorrectionConfirmation] = useState("");
  const [correctionCaseSaving, setCorrectionCaseSaving] = useState<string | null>(null);
  const [correctionFeedback, setCorrectionFeedback] = useState<string | null>(null);
  const [correctionApprovalKeys, setCorrectionApprovalKeys] = useState<Record<string,string>>({});
  const [requestIdempotencyKey, setRequestIdempotencyKey] = useState<string | null>(null);
  const [requestSourceKind, setRequestSourceKind] = useState<"cash_minor" | "tahawy">("cash_minor");
  const [requestSourceEntryId, setRequestSourceEntryId] = useState("");
  const [requestCorrectionAmount, setRequestCorrectionAmount] = useState("");
  const [requestReason, setRequestReason] = useState("");
  const [requestSaving, setRequestSaving] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState<string | null>(null);
  const [myCorrectionRequests, setMyCorrectionRequests] = useState<MyCorrectionRequestsResult | null>(null);
  const [requestStatusRefreshing, setRequestStatusRefreshing] = useState(false);
  const [v3SettlementOrderId, setV3SettlementOrderId] = useState("");
  const [v3SettlementConfirmation, setV3SettlementConfirmation] = useState("");
  const [v3SettlementBusy, setV3SettlementBusy] = useState(false);
  const [v3SettlementResult, setV3SettlementResult] = useState<V3SettlementResult | null>(null);
  const [v3SettlementError, setV3SettlementError] = useState<string | null>(null);
  const [tahawyCompensationQueue, setTahawyCompensationQueue] = useState<TahawyCompensationQueueResult | null>(null);
  const [tahawyCompensationLoaded, setTahawyCompensationLoaded] = useState(false);
  const [tahawyCompensationRefreshing, setTahawyCompensationRefreshing] = useState(false);
  const [tahawyApprovalReasons, setTahawyApprovalReasons] = useState<Record<string,string>>({});
  const [tahawyApprovalConfirmations, setTahawyApprovalConfirmations] = useState<Record<string,string>>({});
  const [tahawyApprovalKeys, setTahawyApprovalKeys] = useState<Record<string,string>>({});
  const [tahawyApprovalNeedsRefresh, setTahawyApprovalNeedsRefresh] = useState<Record<string,boolean>>({});
  const [tahawyApprovalBusy, setTahawyApprovalBusy] = useState<string | null>(null);
  const [tahawyApprovalFeedback, setTahawyApprovalFeedback] = useState<string | null>(null);
  const [currencyDefinitionStatus, setCurrencyDefinitionStatus] = useState<CurrencyDefinitionStatusState | null>(null);
  const [currencyBulkReason, setCurrencyBulkReason] = useState("");
  const [currencyBulkConfirmation, setCurrencyBulkConfirmation] = useState("");
  const [currencyBulkBusy, setCurrencyBulkBusy] = useState(false);
  const [currencyBulkFeedback, setCurrencyBulkFeedback] = useState<string | null>(null);


  async function prepareV3ReferralSettlementPlan() {
    const orderId = v3SettlementOrderId.trim();
    if (!orderId || v3SettlementConfirmation.trim() !== "إعداد خطة إحالة V3" || v3SettlementBusy) return;
    setV3SettlementBusy(true);
    setV3SettlementResult(null);
    setV3SettlementError(null);
    try {
      const response = await prepareOwnerReferralV3Settlement({ data: { orderId } });
      setV3SettlementResult(response);
      if (response.ok) {
        setV3SettlementConfirmation("");
      }
    } catch {
      setV3SettlementError("تعذر إثبات نتيجة إعداد الخطة. أعد المحاولة بالمعرّف نفسه؛ العملية مصممة للتكرار الآمن ولا تصرف الأموال.");
    } finally {
      setV3SettlementBusy(false);
    }
  }

  async function refreshTahawyCompensationQueue() {
    if (tahawyCompensationRefreshing) return;
    setTahawyCompensationRefreshing(true);
    try {
      const response = await getOwnerTahawyAggregationCompensationQueue({ data: { limit: 50 } });
      setTahawyCompensationQueue(response);
      if (response.ok) setTahawyApprovalNeedsRefresh({});
    } catch {
      setTahawyCompensationQueue(null);
    } finally {
      setTahawyCompensationRefreshing(false);
    }
  }

  async function approveTahawyCompensation(caseId: string) {
    const approvalReason = (tahawyApprovalReasons[caseId] ?? "").trim();
    const confirmation = tahawyApprovalConfirmations[caseId] ?? "";
    if (approvalReason.length < 10 || confirmation.trim() !== "اعتماد تعويض تجميع الطحاوي"
      || tahawyApprovalBusy !== null) return;
    setTahawyApprovalBusy(caseId);
    setTahawyApprovalFeedback(null);
    const idempotencyKey = tahawyApprovalKeys[caseId] ?? crypto.randomUUID();
    if (!tahawyApprovalKeys[caseId]) {
      setTahawyApprovalKeys((current) => ({ ...current, [caseId]: idempotencyKey }));
    }
    try {
      const response = await approveOwnerTahawyAggregationCompensation({
        data: {
          caseId, approvalReason, confirmationPhrase: "اعتماد تعويض تجميع الطحاوي", idempotencyKey,
        },
      });
      if (!response.ok) {
        setTahawyApprovalKeys((current) => {
          const next = { ...current };
          delete next[caseId];
          return next;
        });
        setTahawyApprovalFeedback(response.message);
        await refreshTahawyCompensationQueue();
        return;
      }
      setTahawyApprovalKeys((current) => {
        const next = { ...current };
        delete next[caseId];
        return next;
      });
      setTahawyApprovalReasons((current) => ({ ...current, [caseId]: "" }));
      setTahawyApprovalConfirmations((current) => ({ ...current, [caseId]: "" }));
      setTahawyApprovalFeedback(
        response.repeated
          ? "الاعتماد والقيد العكسي والإرجاع المرتبط مسجلة مسبقًا بالمفتاح والسبب نفسيهما."
          : "تم تسجيل الاعتماد المستقل والقيد العكسي والإرجاع المرتبط. لم يحدث صرف أو تحويل إلى محفظة نقدية.",
      );
      await refreshTahawyCompensationQueue();
    } catch {
      // Keep the idempotency key and drafts; require a successful fresh read before retry.
      setTahawyApprovalNeedsRefresh((current) => ({ ...current, [caseId]: true }));
      setTahawyApprovalFeedback("تعذر إثبات نتيجة الاعتماد. احتفظنا بمفتاح التكرار والنص؛ حدّث القائمة وتحقق من حالة الطلب قبل إعادة المحاولة.");
      try {
        const refreshed = await getOwnerTahawyAggregationCompensationQueue({ data: { limit: 50 } });
        setTahawyCompensationQueue(refreshed);
        if (refreshed.ok) setTahawyApprovalNeedsRefresh({});
      } catch {
        setTahawyCompensationQueue(null);
      }
    } finally {
      setTahawyApprovalBusy(null);
    }
  }

  async function auditV4ReferralOrder() {
    const orderId = v4AuditOrderId.trim();
    if (!orderId || v4AuditLoading) return;
    setV4AuditLoading(true);
    setV4AuditResult(null);
    try {
      setV4AuditResult(await getOwnerPendingReferralV4CanonicalAudit({ data: { orderId } }));
    } catch {
      setV4AuditResult(null);
    } finally {
      setV4AuditLoading(false);
    }
  }

  async function refreshMyCorrectionRequests() {
    if (requestStatusRefreshing) return;
    setRequestStatusRefreshing(true);
    try {
      setMyCorrectionRequests(await getMyBudgetSurplusCorrectionRequests());
    } catch {
      setMyCorrectionRequests(null);
    } finally {
      setRequestStatusRefreshing(false);
    }
  }

  useEffect(() => {
    let active = true;
    void getOwnerBudgetSurplusLedger()
      .then((response) => { if (active) setResult(response); })
      .catch(() => {
        if (active) setResult({ ok: false, message: "تعذر تحميل دفتر الفائض بأمان." });
      })
      .finally(() => { if (active) setLoading(false); });
    void getMyBudgetSurplusCorrectionRequests()
      .then((response) => { if (active) setMyCorrectionRequests(response); })
      .catch(() => { if (active) setMyCorrectionRequests(null); });
    void getOwnerCommissionLedgerAudit({ data: { limit: 200 } })
      .then((response) => { if (active) setCommissionLedgerAudit(response); })
      .catch(() => { if (active) setCommissionLedgerAudit(null); })
      .finally(() => { if (active) setCommissionLedgerAuditLoading(false); });
    void getOwnerCurrencyDefinitionStatus().then((response) => { if (active) setCurrencyDefinitionStatus(response); }).catch(() => { if (active) setCurrencyDefinitionStatus({ ok: false, message: "تعذر تحميل حالة تعريف العملة." }); });
    void getOwnerTahawyAggregationCompensationQueue({ data: { limit: 50 } })
      .then((response) => { if (active) { setTahawyCompensationQueue(response); setTahawyCompensationLoaded(true); } })
      .catch(() => { if (active) { setTahawyCompensationQueue(null); setTahawyCompensationLoaded(true); } });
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

  async function approveSurplusCorrection(caseId: string) {
    if (correctionReason.trim().length < 10 ||
        correctionConfirmation.trim() !== "اعتماد تصحيح فائض الميزانية" ||
        correctionCaseSaving !== null) return;
    setCorrectionCaseSaving(caseId);
    setCorrectionFeedback(null);
    try {
      const approvalIdempotencyKey = correctionApprovalKeys[caseId] ?? crypto.randomUUID();
      if (!correctionApprovalKeys[caseId]) {
        setCorrectionApprovalKeys((current) => ({ ...current, [caseId]: approvalIdempotencyKey }));
      }
      const response = await approveOwnerBudgetSurplusCorrection({
        data: {
          caseId,
          approvalReason: correctionReason.trim(),
          idempotencyKey: approvalIdempotencyKey,
          confirmationPhrase: "اعتماد تصحيح فائض الميزانية",
        },
      });
      if (!response.ok) {
        setCorrectionFeedback(response.message);
        // Reconcile stale owner UI after a definitive rejection (for example, another
        // independent approval may have completed while this page was open).
        try {
          const refreshed = await getOwnerBudgetSurplusLedger();
          if (refreshed.ok) setResult(refreshed);
        } catch {
          // Preserve the server response; the next explicit page load can reconcile it.
        }
        return;
      }
      setCorrectionApprovalKeys((current) => {
        const next = { ...current };
        delete next[caseId];
        return next;
      });
      try {
        const refreshed = await getOwnerBudgetSurplusLedger();
        if (refreshed.ok) {
          setResult(refreshed);
          setCorrectionFeedback("تم التحقق من القيد العكسي المرتبط. القيد الأصلي لم يتغير.");
        } else {
          setCorrectionFeedback("تم التحقق من الاعتماد والقيد العكسي، لكن تعذرت إعادة قراءة الدفتر؛ حدّث الصفحة لمراجعة السجل.");
        }
      } catch {
        setCorrectionFeedback("تم التحقق من الاعتماد والقيد العكسي، لكن تعذرت إعادة قراءة الدفتر؛ حدّث الصفحة لمراجعة السجل.");
      }
      setCorrectionReason("");
      setCorrectionConfirmation("");
    } catch {
      // The request may have committed even if its response was lost. Refresh the
      // authoritative ledger, but retain the same idempotency key for safe replay.
      try {
        const refreshed = await getOwnerBudgetSurplusLedger();
        if (refreshed.ok) setResult(refreshed);
      } catch {
        // Keep the outcome explicitly uncertain; do not discard the replay key.
      }
      setCorrectionFeedback("تعذر إثبات نتيجة الاعتماد. حُدّثت الحالة إن أمكن؛ راجع سجل التصحيح قبل إعادة المحاولة.");
    } finally {
      setCorrectionCaseSaving(null);
    }
  }

  async function submitBudgetSurplusCorrectionRequest() {
    if (requestSaving || requestSourceEntryId.trim().length === 0 ||
        !/^[1-9][0-9]*$/.test(requestCorrectionAmount) || requestReason.trim().length < 10) return;
    setRequestSaving(true);
    setRequestFeedback(null);
    const activeRequestIdempotencyKey = requestIdempotencyKey ?? crypto.randomUUID();
    if (!requestIdempotencyKey) setRequestIdempotencyKey(activeRequestIdempotencyKey);
    try {
      const response = await requestMyBudgetSurplusCorrection({
        data: {
          sourceKind: requestSourceKind,
          sourceEntryId: requestSourceEntryId.trim(),
          correctionAmountText: requestCorrectionAmount,
          requestReason: requestReason.trim(),
          idempotencyKey: activeRequestIdempotencyKey,
        },
      });
      if (!response.ok) {
        setRequestFeedback(response.message);
        return;
      }
      setRequestFeedback(response.replayed
        ? `الطلب مسجل مسبقًا. رقم الطلب: ${response.caseId} — الحالة: ${response.status}.`
        : `تم تسجيل طلب التصحيح للمراجعة المستقلة. رقم الطلب: ${response.caseId}.`);
      try {
        const refreshedRequests = await getMyBudgetSurplusCorrectionRequests();
        setMyCorrectionRequests(refreshedRequests);
        if (!refreshedRequests.ok) {
          setRequestFeedback("تم تسجيل الطلب، لكن تعذرت قراءة حالة المتابعة. استخدم تحديث القائمة لمراجعة الحالة.");
        }
      } catch {
        setMyCorrectionRequests(null);
        setRequestFeedback("تم تسجيل الطلب، لكن تعذرت إعادة تحميل قائمة المتابعة. استخدم تحديث القائمة لمراجعة حالته.");
      }
      setRequestSourceEntryId("");
      setRequestCorrectionAmount("");
      setRequestReason("");
      setRequestIdempotencyKey(null);
    } catch {
      setRequestFeedback("تعذر تأكيد تسجيل الطلب. راجع سجل الطلبات قبل إعادة المحاولة.");
    } finally {
      setRequestSaving(false);
    }
  }

  async function refreshCurrencyDefinitionStatus() {
    try {
      setCurrencyDefinitionStatus(await getOwnerCurrencyDefinitionStatus());
    } catch {
      setCurrencyDefinitionStatus({ ok: false, message: "تعذر تحميل حالة تعريف العملة." });
    }
  }

  async function importAndApproveAllCurrencies() {
    const reason = currencyBulkReason.trim();
    if (reason.length < 10 || currencyBulkConfirmation.trim() !== "اعتماد جميع عملات ISO 4217" || currencyBulkBusy) return;
    setCurrencyBulkBusy(true);
    setCurrencyBulkFeedback(null);
    try {
      const response = await importAndApproveAllIso4217Currencies({
        data: { approvalReason: reason, confirmationPhrase: "اعتماد جميع عملات ISO 4217" },
      });
      setCurrencyBulkFeedback(response.ok
        ? `تم التحقق من ${response.sourceCurrencyCount} عملة في إصدار SIX بتاريخ ${response.publicationDate}. تغييرات الإصدار الحالي: ${response.currentReleaseEventCount}. العملات النشطة: ${response.totalActiveCurrencies}. العملات المسحوبة: ${response.withdrawnCurrencies}. بصمة المصدر: ${response.sourceSha256}.`
        : response.message);
      if (response.ok) {
        setCurrencyBulkReason("");
        setCurrencyBulkConfirmation("");
        await refreshCurrencyDefinitionStatus();
      }
    } catch {
      setCurrencyBulkFeedback("تعذر إثبات نتيجة الاستيراد والاعتماد. حدّث حالة سجل العملات قبل إعادة المحاولة.");
    } finally {
      setCurrencyBulkBusy(false);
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
          {ownerModules.map((module) =>
            module.id === "agents" ? (
              <a className="sw-owner-module" href="/agents" key={module.id}>
                <span className="sw-overline">متاحة جزئيًا</span>
                <h3>{module.title}</h3>
                <p>{module.description}</p>
                <small>فتح سجل الوكلاء — صلاحية المالك مطلوبة على الخادم</small>
              </a>
            ) : (
              <article className="sw-owner-module" key={module.id}>
                <span className="sw-overline">وحدة قابلة للتوسّع</span>
                <h3>{module.title}</h3>
                <p>{module.description}</p>
                <small>{module.status}</small>
              </article>
            ),
          )}
        </div>
      </section>

      <section className="sw-dashboard-state" aria-labelledby="currency-definition-approval-title">
        <p className="sw-overline">OWNER ONLY · CURRENCY POLICY</p>
        <h2 id="currency-definition-approval-title">استيراد واعتماد جميع العملات</h2>
        <p>
          هذا الإجراء يتحقق من قائمة SIX ISO 4217 الحالية مباشرة، ويستبعد رموز الصناديق والمعادن الثمينة ووحدات السندات والاختبار وعدم وجود عملة، ثم يسجل الرمز والرقم الدولي والدقة المنشورة لكل عملة مؤهلة. لا يعتمد أسعار صرف ولا ينفذ أي حركة مالية.
        </p>
        {currencyDefinitionStatus?.ok ? (
          <>
            <p role="status">
              العملات المعتمدة: <strong>{currencyDefinitionStatus.approvedCount}</strong>
              {" · "}تعريفات تنتظر الاعتماد: <strong>{currencyDefinitionStatus.pendingCount}</strong>
              {" · "}عملات مسحوبة من القائمة: <strong>{currencyDefinitionStatus.withdrawnCount}</strong>
              {" · "}منتجات تحتاج مراجعة العملة: <strong>{currencyDefinitionStatus.staleProductCount}</strong>
            </p>
            {currencyDefinitionStatus.approvedCurrencies.length > 0 ? (
              <ul>
                {currencyDefinitionStatus.approvedCurrencies.map((item) => (
                  <li key={item.currency_code}>
                    <strong>{item.currency_code}</strong> · ISO {item.iso_numeric_code} · دقة {item.minor_unit_precision} · {item.source_release}
                  </li>
                ))}
              </ul>
            ) : <p>لا توجد عملات معتمدة بعد. لن يقبل النظام إدخال منتجات أو طلبات حتى اعتماد تعريفاتها.</p>}
          </>
        ) : currencyDefinitionStatus ? <p role="status">{currencyDefinitionStatus.message}</p> : <p>جارٍ تحميل سجل العملات…</p>}
        <div className="sw-owner-policy-form">
          <label htmlFor="currency-bulk-reason">سبب اعتماد جميع العملات</label>
          <textarea id="currency-bulk-reason" value={currencyBulkReason}
            onChange={(event) => setCurrencyBulkReason(event.target.value)} rows={3} maxLength={500}
            placeholder="اعتماد مجموعة العملات الحالية من مصدر SIX الرسمي وفق موافقة المالك." />
          <label htmlFor="currency-bulk-confirmation">اكتب عبارة التأكيد: اعتماد جميع عملات ISO 4217</label>
          <input id="currency-bulk-confirmation" value={currencyBulkConfirmation}
            onChange={(event) => setCurrencyBulkConfirmation(event.target.value)} autoComplete="off" />
          <button type="button" className="sw-nav-cta"
            disabled={currencyBulkBusy || currencyBulkReason.trim().length < 10 || currencyBulkConfirmation.trim() !== "اعتماد جميع عملات ISO 4217"}
            onClick={() => void importAndApproveAllCurrencies()}>
            {currencyBulkBusy ? "جارٍ التحقق من SIX واعتماد العملات…" : "استيراد واعتماد العملات الرسمية كلها"}
          </button>
          {currencyBulkFeedback ? <p role="status">{currencyBulkFeedback}</p> : null}
          <button type="button" className="sw-nav-cta" disabled={currencyBulkBusy}
            onClick={() => void refreshCurrencyDefinitionStatus()}>تحديث حالة تعريف العملة</button>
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

      <section className="sw-dashboard-state" aria-labelledby="tahawy-compensation-review-title"
        aria-busy={tahawyCompensationRefreshing || tahawyApprovalBusy !== null}>
        <p className="sw-overline">OWNER ONLY · TAHAWY COMPENSATION</p>
        <h2 id="tahawy-compensation-review-title">طلبات تعويض تجميع TAHAWY</h2>
        <p>
          تعرض القائمة الطلبات المفتوحة بعد إعادة مطابقة لقطة المصدر الحالية مع اللقطة المحفوظة.
          الاعتماد ينشئ قيدًا عكسيًا مرتبطًا وقيود إرجاع للمصدر فقط؛ لا يحرر الاحتياطي ولا يصرف
          أموالًا ولا يحوّلها إلى محفظة نقدية ولا يصدر وحدات SWENETR.
        </p>
        <button type="button" className="sw-nav-cta" disabled={tahawyCompensationRefreshing}
          onClick={() => void refreshTahawyCompensationQueue()}>
          {tahawyCompensationRefreshing ? "جارٍ تحديث طلبات التعويض…" : "تحديث طلبات التعويض"}
        </button>
        {!tahawyCompensationLoaded ? (
          <p role="status">جارٍ تحميل قائمة طلبات التعويض والتحقق من أدلتها…</p>
        ) : tahawyCompensationQueue === null ? (
          <p role="alert">تعذر تحميل قائمة التعويضات. لا تعتبر القائمة الفارغة دليلًا على عدم وجود طلبات؛ أعد التحديث.</p>
        ) : !tahawyCompensationQueue.ok ? (
          <p role="alert">{tahawyCompensationQueue.message}</p>
        ) : tahawyCompensationQueue.cases.length === 0 ? (
          <p>لا توجد طلبات تعويض مفتوحة ضمن أقدم {tahawyCompensationQueue.limit} طلبًا.</p>
        ) : (
          <div className="sw-owner-policy-audit">
            {tahawyCompensationQueue.cases.map((item) => (
              <article className="sw-owner-module" key={item.id}>
                <h3><code>{item.id}</code></h3>
                <p>
                  المستفيد: <code>{item.beneficiaryUserId}</code>
                  {" · "}قيد المطالبة: <code>{item.claimEntryId}</code>
                  {" · "}الاستحقاق الأصلي: <code>{item.sourceEntitlementId}</code>
                </p>
                <p>
                  نوع المصدر: {item.sourceEntitlementType === "referral_v3_tahawy_only_settlement_line"
                    ? "دفتر TAHAWY المستقل" : "دفتر الإحالة النقدي وTAHAWY"}
                  {" · "}المسار النقدي: {item.sourceMechanismMinor ?? "غير منطبق"}
                  {" · "}مسار TAHAWY: {item.sourceMechanismTahawy}
                  {" · "}مُعدّ الخطة الأصلية: <code>{item.settlementPreparedByUserId ?? "غير متاح في السجل التاريخي"}</code>
                </p>
                <p>
                  القيمة المصدرية: <code>{item.amountTahawy} TAHAWY</code>
                  {" · "}
                  {item.sourceMechanismMinor !== null
                    ? <>المقابل النقدي المحاسبي: <code>{item.amountMinor} {item.sourceCurrency} بوحدات صغرى</code></>
                    : "لا يوجد مقابل نقدي في هذا الاستحقاق المستقل"}
                </p>
                <p>
                  سبب الطلب: <strong>{item.reasonCode}</strong>
                  {" · "}التسوية: <code>{item.sourceSettlementId}</code>
                </p>
                <p>
                  الاحتياطي النقدي: <code>{item.reserveId ?? "غير منطبق — استحقاق TAHAWY مستقل"}</code>
                  {" · "}الحجز: <code>{item.holdId}</code>
                  {" · "}سطر الحجز: <code>{item.holdLineId}</code>
                  {" · "}التسجيل: <code>{item.enrollmentId}</code>
                </p>
                <p>بصمة دليل المصدر: <code>{item.evidenceSnapshotSha256}</code></p>
                <small>تاريخ الطلب: <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("ar-EG")}</time></small>
                <div className="sw-owner-policy-form">
                  <label htmlFor={`tahawy-approval-reason-${item.id}`}>سبب الاعتماد (10 أحرف على الأقل)</label>
                  <textarea
                    id={`tahawy-approval-reason-${item.id}`}
                    value={tahawyApprovalReasons[item.id] ?? ""}
                    minLength={10}
                    maxLength={500}
                    rows={3}
                    disabled={tahawyApprovalBusy !== null || Boolean(tahawyApprovalKeys[item.id])}
                    onChange={(event) => setTahawyApprovalReasons((current) => ({ ...current, [item.id]: event.currentTarget.value }))}
                  />
                  <label htmlFor={`tahawy-approval-confirmation-${item.id}`}>اكتب عبارة التأكيد التالية كما هي: اعتماد تعويض تجميع الطحاوي</label>
                  <input
                    id={`tahawy-approval-confirmation-${item.id}`}
                    value={tahawyApprovalConfirmations[item.id] ?? ""}
                    maxLength={100}
                    autoComplete="off"
                    spellCheck={false}
                    disabled={tahawyApprovalBusy !== null || Boolean(tahawyApprovalKeys[item.id])}
                    onChange={(event) => setTahawyApprovalConfirmations((current) => ({ ...current, [item.id]: event.currentTarget.value }))}
                  />
                  <button type="button" className="sw-nav-cta"
                    disabled={tahawyApprovalBusy !== null || tahawyApprovalNeedsRefresh[item.id] === true
                      || (tahawyApprovalReasons[item.id] ?? "").trim().length < 10
                      || (tahawyApprovalConfirmations[item.id] ?? "").trim() !== "اعتماد تعويض تجميع الطحاوي"}
                    onClick={() => void approveTahawyCompensation(item.id)}>
                    {tahawyApprovalBusy === item.id ? "جارٍ التحقق من الاعتماد…" : "اعتماد مستقل وتسجيل القيد العكسي"}
                  </button>
                  {tahawyApprovalKeys[item.id] ? (
                    <small>
                      {tahawyApprovalNeedsRefresh[item.id]
                        ? "نتيجة المحاولة السابقة غير محسومة؛ أُبقي مفتاح التكرار والنص كما هما. يجب نجاح تحديث القائمة قبل إعادة المحاولة."
                        : "تم الإبقاء على مفتاح التكرار نفسه؛ أي إعادة محاولة ستستخدم السبب والمفتاح نفسيهما."}
                    </small>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
        {tahawyApprovalFeedback ? <p role="status">{tahawyApprovalFeedback}</p> : null}
      </section>

      <section className="sw-dashboard-state" aria-labelledby="owner-security-title">
        <h2 id="owner-security-title">طبقات الحماية</h2>
        <ul>
          <li>التحقق من هوية المالك في الخادم عند كل طلب حساس، مع الرفض الافتراضي عند نقص الإعدادات.</li>
          <li>فصل صلاحيات الاطلاع عن صلاحيات التعديل والتصدير والصرف.</li>
          <li>سجل تدقيق للعمليات الحساسة، مع الحفاظ على قواعد المحاسبة وثبات الاستحقاقات.</li>
          <li>المحافظ الإلكترونية وتدفقات الدفع تظل غير مفعّلة حتى اكتمال الربط والاختبارات والمراجعة القانونية.</li>
        </ul>
      </section>

      {!loading && result?.ok !== true ? (
        <section className="sw-dashboard-state" aria-labelledby="budget-surplus-correction-request-title">
          <p className="sw-overline">BUDGET SURPLUS · CORRECTION REQUEST</p>
          <h2 id="budget-surplus-correction-request-title">تقديم طلب مراجعة قيد فائض الميزانية</h2>
          <p>هذا النموذج يسجل طلبًا فقط ولا يغيّر أي رصيد. لا بد أن يراجع صاحب المشروع الطلب ويعتمده بصورة مستقلة قبل إنشاء القيد العكسي.</p>
          <div className="sw-owner-policy-form">
            <label htmlFor="surplus-correction-source-kind">نوع الدفتر</label>
            <select id="surplus-correction-source-kind" value={requestSourceKind}
              disabled={requestSaving}
              onChange={(event) => { setRequestSourceKind(event.currentTarget.value as "cash_minor" | "tahawy"); setRequestIdempotencyKey(null); }}>
              <option value="cash_minor">فائض نقدي — وحدة العملة الصغرى</option>
              <option value="tahawy">فائض TAHAWY</option>
            </select>
            <label htmlFor="surplus-correction-source-id">معرّف القيد الأصلي</label>
            <input id="surplus-correction-source-id" value={requestSourceEntryId}
              maxLength={128} disabled={requestSaving}
              onChange={(event) => { setRequestSourceEntryId(event.currentTarget.value); setRequestIdempotencyKey(null); }}
              autoComplete="off" />
            <label htmlFor="surplus-correction-amount">مبلغ التصحيح المطلوب (عدد صحيح موجب)</label>
            <input id="surplus-correction-amount" inputMode="numeric" value={requestCorrectionAmount}
              maxLength={120} disabled={requestSaving}
              onChange={(event) => { setRequestCorrectionAmount(event.currentTarget.value); setRequestIdempotencyKey(null); }}
              autoComplete="off" />
            <label htmlFor="surplus-correction-request-reason">سبب طلب التصحيح (10 أحرف على الأقل)</label>
            <textarea id="surplus-correction-request-reason" value={requestReason}
              minLength={10} maxLength={500} rows={3} disabled={requestSaving}
              onChange={(event) => { setRequestReason(event.currentTarget.value); setRequestIdempotencyKey(null); }} />
            <button type="button" className="sw-nav-cta"
              disabled={requestSaving || requestSourceEntryId.trim().length === 0 ||
                !/^[1-9][0-9]*$/.test(requestCorrectionAmount) || requestReason.trim().length < 10}
              onClick={() => void submitBudgetSurplusCorrectionRequest()}>
              {requestSaving ? "جارٍ تسجيل الطلب…" : "إرسال طلب المراجعة"}
            </button>
          </div>
          {requestFeedback ? <p role="status">{requestFeedback}</p> : null}
        </section>
      ) : null}

      {(myCorrectionRequests?.ok !== true || myCorrectionRequests.requests.length > 0) ? (
        <section className="sw-dashboard-state" aria-labelledby="my-surplus-correction-requests-title" aria-busy={requestStatusRefreshing}>
          <h2 id="my-surplus-correction-requests-title">متابعة طلبات التصحيح التي قدمتها</h2>
          <p>تعرض هذه القائمة أحدث 100 طلب كحد أقصى؛ لا يعني غياب الطلبات الأقدم أنها حُذفت من السجل.</p>
          <button type="button" className="sw-nav-cta" disabled={requestStatusRefreshing}
            onClick={() => void refreshMyCorrectionRequests()}>
            {requestStatusRefreshing ? "جارٍ تحديث الحالة…" : "تحديث حالة الطلبات"}
          </button>
          {myCorrectionRequests === null ? (
            <p role="alert">تعذر تحميل حالة الطلبات. لا تعتبر القائمة الفارغة دليلاً على عدم تسجيل طلب؛ حدّث الحالة للمراجعة.</p>
          ) : !myCorrectionRequests.ok ? (
            <p role="alert">{myCorrectionRequests.message}</p>
          ) : myCorrectionRequests.requests.length === 0 ? (
            <p>لا توجد طلبات تصحيح مسجلة لهذا الحساب ضمن أحدث 100 طلب.</p>
          ) : (
          <div className="sw-table-wrap">
            <table>
              <thead><tr><th>رقم الطلب</th><th>الحالة</th><th>القيد الأصلي</th><th>الدفتر</th><th>المبلغ المطلوب</th><th>المبلغ المعكوس</th><th>تاريخ الطلب</th></tr></thead>
              <tbody>
                {myCorrectionRequests.requests.map((item) => (
                  <tr key={item.id}>
                    <td><code>{item.id}</code></td>
                    <td>{item.status === "requested" ? "بانتظار مراجعة المالك" : item.status === "approved" ? "اعتماد مسجل — القيد العكسي غير مثبت؛ يلزم التدقيق" : "تم إثبات القيد العكسي المرتبط"}</td>
                    <td><code>{item.source_entry_id}</code></td>
                    <td>{item.source_kind === "cash_minor" ? "نقدي" : "TAHAWY"}</td>
                    <td><code>{item.correction_amount_text} {item.source_kind === "cash_minor" ? "وحدة صغرى" : "TAHAWY"}</code></td>
                    <td><code>{item.reversed_amount_text ? `${item.reversed_amount_text} ${item.source_kind === "cash_minor" ? "وحدة صغرى" : "TAHAWY"}` : "—"}</code></td>
                    <td>{item.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </section>
      ) : null}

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
          <h2>عدد القيود حسب العملة والمصدر</h2>
          <p>لا تُجمع المبالغ هنا؛ دقة الوحدات الصغرى التاريخية وإصدار تعريف العملة غير موثقين لكل قيد. تُعرض المبالغ التفصيلية كقيم خام فقط.</p>
          {result.totals.length === 0 ? <p>لا توجد قيود فائض مسجلة حتى الآن.</p> : (
            <div className="sw-table-wrap">
              <table>
                <thead><tr><th>العملة</th><th>المصدر</th><th>عدد القيود</th></tr></thead>
                <tbody>
                  {result.totals.map((total) => (
                    <tr key={total.currency + ":" + total.bucket_key}>
                      <td>{total.currency}</td><td>{total.bucket_key}</td><td>{total.entries}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h2>طلبات تصحيح الفائض والموافقات المستقلة</h2>
          <p>تعرض هذه القائمة أحدث 500 طلب فقط؛ إجماليات الصافي أدناه محسوبة من كامل السجل. لا يتغير القيد الأصلي. لا يُسجل الأثر العكسي إلا بعد اعتماد صاحب المشروع، ويظل كل قيد مرتبطًا بمصدره وعملته ومكوّنه.</p>
          {correctionFeedback ? <p role="status">{correctionFeedback}</p> : null}
          {result.correctionCases.length === 0 ? <p>لا توجد طلبات تصحيح.</p> : (
            <div className="sw-table-wrap">
              <table>
                <thead><tr><th>الحالة</th><th>نوع الدفتر</th><th>القيد الأصلي</th><th>المكوّن</th><th>المبلغ الأصلي</th><th>مبلغ التصحيح</th><th>مقدم الطلب</th><th>السبب</th><th>الإجراء</th></tr></thead>
                <tbody>
                  {result.correctionCases.map((item) => (
                    <tr key={item.id}>
                      <td>{item.status}</td>
                      <td>{item.source_kind === "cash_minor" ? "نقدي — وحدة صغرى" : "TAHAWY"}</td>
                      <td><code>{item.source_entry_id}</code></td>
                      <td>{item.component_key}</td>
                      <td><code>{item.source_kind === "cash_minor" ? `${item.source_amount_text} ${item.currency} (وحدة صغرى)` : `${item.source_amount_text} TAHAWY`}</code></td>
                      <td><code>{item.source_kind === "cash_minor" ? `${item.correction_amount_text} ${item.currency} (وحدة صغرى)` : `${item.correction_amount_text} TAHAWY`}</code></td>
                      <td><code>{item.requester_user_id}</code></td>
                      <td>{item.request_reason}</td>
                      <td>
                        {item.status === "requested" ? (
                          <button type="button" disabled={correctionCaseSaving !== null || correctionReason.trim().length < 10 || correctionConfirmation.trim() !== "اعتماد تصحيح فائض الميزانية"} onClick={() => void approveSurplusCorrection(item.id)}>
                            {correctionCaseSaving === item.id ? "جارٍ الاعتماد…" : "اعتماد القيد العكسي"}
                          </button>
                        ) : item.status === "reversed" ? "تم العكس" : "اعتماد مسجل — يلزم تدقيق الحالة"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {result.correctionCases.some((item) => item.status === "requested") ? (
            <div className="sw-form-grid">
              <label>سبب المراجعة المستقلة
                <textarea value={correctionReason} onChange={(event) => {
                  setCorrectionReason(event.target.value);
                  setCorrectionApprovalKeys({});
                }} minLength={10} maxLength={500} />
              </label>
              <label>عبارة التأكيد
                <input value={correctionConfirmation} onChange={(event) => setCorrectionConfirmation(event.target.value)} autoComplete="off" />
              </label>
              <p>اكتب: اعتماد تصحيح فائض الميزانية</p>
            </div>
          ) : null}
          {result.correctionReversals.length > 0 ? (
            <>
              <h3>سجل القيود العكسية — أحدث 500 قيد</h3>
              <div className="sw-table-wrap">
                <table>
                  <thead><tr><th>التاريخ</th><th>القيد الأصلي</th><th>النوع</th><th>المبلغ العكسي</th><th>معرّف الطلب</th></tr></thead>
                  <tbody>
                    {result.correctionReversals.map((entry) => (
                      <tr key={entry.id}>
                        <td>{entry.created_at}</td><td><code>{entry.source_entry_id}</code></td>
                        <td>{entry.source_kind === "cash_minor" ? "نقدي" : "TAHAWY"}</td>
                        <td><code>{entry.source_kind === "cash_minor" ? `${entry.amount_text} ${entry.currency} (وحدة صغرى)` : `${entry.amount_text} TAHAWY`}</code></td>
                        <td><code>{entry.case_id}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
          <h2>صافي فائض الميزانية بعد القيود العكسية المعتمدة</h2>
          <p>القيمة الصافية تخصيصية بعد خصم القيود العكسية المرتبطة فقط. لا ينتج عنها صرف أو تحويل أو قيد في محفظة.</p>
          <h3>صافي الفائض النقدي</h3>
          {result.cashNetTotals.length === 0 ? <p>لا توجد أرصدة فائض نقدي.</p> : (
            <div className="sw-table-wrap">
              <table>
                <thead><tr><th>معرّف التخصيص</th><th>المكوّن</th><th>العملة</th><th>الصافي (وحدة صغرى)</th></tr></thead>
                <tbody>
                  {result.cashNetTotals.map((item) => (
                    <tr key={`${item.allocation_id}:${item.bucket_key}:${item.currency}`}>
                      <td><code>{item.allocation_id}</code></td><td>{item.bucket_key}</td>
                      <td>{item.currency}</td><td><code>{item.amount_minor}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h3>صافي فائض TAHAWY</h3>
          {result.tahawyNetTotals.length === 0 ? <p>لا توجد أرصدة فائض TAHAWY.</p> : (
            <div className="sw-table-wrap">
              <table>
                <thead><tr><th>معرّف التخصيص</th><th>المكوّن</th><th>العملة</th><th>الصافي بالطحاوي</th></tr></thead>
                <tbody>
                  {result.tahawyNetTotals.map((item) => (
                    <tr key={`${item.allocation_id}:${item.component_key}:${item.currency}`}>
                      <td><code>{item.allocation_id}</code></td><td>{item.component_key}</td>
                      <td>{item.currency}</td><td><code>{item.amount_tahawy}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h2>قيود فائض TAHAWY الدقيقة — أحدث 500 قيد</h2>
          <p>هذه قائمة تفصيلية محدودة بأحدث 500 قيد؛ صافي TAHAWY أعلاه محسوب من كامل السجل. تُعرض القيم كنصوص دقيقة دون تحويلها إلى أرقام عائمة، للحفاظ على كل وحدة طحاوي.</p>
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
          <h2>دفتر فائض العمولة الموحد — المصدر المحاسبي المعتمد</h2>
          <p>
            هذا العرض يقرأ من دفتر العمولة المركزي غير القابل للتعديل. لا تُجمع وحدات
            العملة الصغرى مع وحدات TAHAWY، وقيد memo لا يعني تحصيلًا أو صرفًا.
          </p>
          {result.canonicalBudgetSurplusEntries.length === 0 ? (
            <p>لا توجد قيود فائض في دفتر العمولة المركزي.</p>
          ) : (
            <div className="sw-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>المكوّن</th>
                    <th>المبلغ ووحدة القياس</th>
                    <th>الحالة والاتجاه</th>
                    <th>الطلب</th>
                    <th>المصدر</th>
                  </tr>
                </thead>
                <tbody>
                  {result.canonicalBudgetSurplusEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.created_at}</td>
                      <td>{entry.component}</td>
                      <td>
                        {entry.unit_domain === "currency_minor" ? (
                          <>
                            <code>
                              {entry.amount_minor ?? "0"} {entry.currency ?? ""} (وحدة صغرى)
                            </code>
                            <small>
                              الدقة: {entry.currency_minor_unit_precision} · إصدار التعريف: {entry.currency_definition_version_id}
                            </small>
                          </>
                        ) : (
                          <>
                            <code>{entry.amount_tahawy ?? "0"} TAHAWY</code>
                            <small>
                              أصل الاحتساب: {entry.source_amount_minor ?? "—"} {entry.source_currency ?? "—"}
                              · الدقة: {entry.source_currency_minor_unit_precision ?? "—"}
                              · إصدار التعريف: {entry.source_currency_definition_version_id ?? "—"}
                            </small>
                          </>
                        )}
                      </td>
                      <td>{entry.disposition} · {entry.direction}</td>
                      <td><code>{entry.order_id ?? "—"}</code></td>
                      <td><code>{entry.source_table}:{entry.source_id}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h2>عرض توافقـي لاستحقاقات فائض العمولة المعلّقة — لا يمثل دفترًا مستقلًا</h2>
          <p>
            الجدول التالي نسخة توافقية قديمة من قيود الوجهة. المرجع المحاسبي هو دفتر
            العمولة الموحد أعلاه؛ لا تجمع القيمتين ولا تعدّهما استحقاقين منفصلين.
          </p>
          {result.pendingDestinationSurplus.length === 0 ? <p>لا توجد استحقاقات فائض معلّقة مسجلة.</p> : (
            <div className="sw-table-wrap">
              <table>
                <thead><tr><th>التاريخ</th><th>المكوّن المصدر</th><th>المبلغ</th><th>السبب</th><th>الحالة</th><th>الطلب</th><th>القيد المصدر</th></tr></thead>
                <tbody>
                  {result.pendingDestinationSurplus.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.created_at}</td><td>{entry.source_component}</td>
                      <td><code>{entry.amount_minor} {entry.currency} (وحدة صغرى)</code><small>الدقة: {entry.currency_minor_unit_precision} · إصدار التعريف: {entry.currency_definition_version_id}</small></td>
                      <td>{entry.reason}</td><td>{entry.status} — غير محصّل</td>
                      <td><code>{entry.order_id}</code></td><td><code>{entry.destination_line_id}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h2>دفتر العمولة المركزي — أحدث 200 قيد من المصدر الوحيد للحقيقة</h2>
          <p>هذا سجل قراءة فقط. تُعرض وحدات العملة الصغرى وTAHAWY منفصلة، مع أصل العملة للطحاوي. لا يجري هذا العرض تحويل عملة أو تحصيلًا أو صرفًا أو تسوية.</p>
          {commissionLedgerAuditLoading ? <p>جارٍ تحميل دفتر العمولة المركزي…</p> : !commissionLedgerAudit ? (
            <p>تعذر تحميل دفتر العمولة المركزي.</p>
          ) : commissionLedgerAudit.ok === false ? (
            <p>{commissionLedgerAudit.message}</p>
          ) : commissionLedgerAudit.entries.length === 0 ? (
            <p>لا توجد قيود في دفتر العمولة المركزي حتى الآن.</p>
          ) : (
            <div className="sw-table-wrap">
              <table>
                <thead><tr><th>التاريخ</th><th>الحساب والمكوّن</th><th>المبلغ ووحدته</th><th>الحالة والاتجاه</th><th>المستفيد / الطلب</th><th>المصدر</th></tr></thead>
                <tbody>
                  {commissionLedgerAudit.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.created_at}</td>
                      <td>{entry.account_code} · {entry.component} · {entry.entry_kind}</td>
                      <td>
                        {entry.unit_domain === "currency_minor" ? (
                          <>
                            <code>{entry.amount_minor ?? "0"} {entry.currency ?? ""} (وحدة صغرى)</code>
                            <small>الدقة: {entry.currency_minor_unit_precision ?? "—"} · إصدار التعريف: {entry.currency_definition_version_id ?? "—"}</small>
                          </>
                        ) : (
                          <>
                            <code>{entry.amount_tahawy ?? "0"} TAHAWY</code>
                            <small>الأصل: {entry.source_amount_minor ?? "—"} {entry.source_currency ?? "—"} · الدقة {entry.source_currency_minor_unit_precision ?? "—"} · إصدار التعريف {entry.source_currency_definition_version_id ?? "—"}</small>
                          </>
                        )}
                      </td>
                      <td>{entry.disposition} · {entry.direction}</td>
                      <td><code>{entry.recipient_id ?? "—"}</code><small>{entry.order_id ?? "—"}</small></td>
                      <td><code>{entry.source_table}:{entry.source_id}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="sw-panel" aria-labelledby="v4-canonical-audit-title">
            <h3 id="v4-canonical-audit-title">مطابقة إحالات V4 مع دفتر العمولة المركزي</h3>
            <p>فحص قراءة فقط يطابق أسطر V4 بالعملة الصغرى وTAHAWY مع مصادرها الأصلية وقيود memo الموجودة. لا ينشئ قيودًا ولا يغيّر الاحتياطيات أو حالة الأموال.</p>
            <label htmlFor="v4-audit-order-id">معرّف الطلب</label>
            <input id="v4-audit-order-id" value={v4AuditOrderId} onChange={(event) => setV4AuditOrderId(event.target.value)} placeholder="Order ID" />
            <button type="button" disabled={!v4AuditOrderId.trim() || v4AuditLoading} onClick={() => void auditV4ReferralOrder()}>
              {v4AuditLoading ? "جارٍ فحص المطابقة…" : "فحص مطابقة V4"}
            </button>
            {v4AuditResult?.ok === true ? (
              <p role="status">
                {v4AuditResult.audit.ok ? "المطابقة مكتملة." : "المطابقة غير مكتملة؛ يلزم مراجعة الأدلة."}
                {" "}العملة الصغرى: {v4AuditResult.audit.counts.currencyV4Lines} / {v4AuditResult.audit.counts.currencyDestinationLines} / {v4AuditResult.audit.counts.currencyJournalEntries}
                {" "}· TAHAWY: {v4AuditResult.audit.counts.tahawyV4Lines} / {v4AuditResult.audit.counts.tahawySourceLines} / {v4AuditResult.audit.counts.tahawyJournalEntries}
                {v4AuditResult.audit.reasons.length > 0 ? <small>{v4AuditResult.audit.reasons.join(" · ")}</small> : null}
              </p>
            ) : v4AuditResult?.ok === false ? (
              <p role="status">{"reason" in v4AuditResult ? v4AuditResult.reason : v4AuditResult.message}</p>
            ) : null}
          </div>
          <h2>سجل القيود النقدية التفصيلي — أحدث 500 قيد</h2>
          {result.entries.length === 0 ? <p>لا توجد قيود ضمن آخر 500 سجل.</p> : (
            <div className="sw-table-wrap">
              <table>
                <thead><tr><th>التاريخ</th><th>المصدر</th><th>المبلغ</th><th>السبب</th><th>معرّف التخصيص</th></tr></thead>
                <tbody>
                  {result.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.created_at}</td><td>{entry.bucket_key}</td>
                      <td><code>{entry.amount_minor} {entry.currency} (وحدة صغرى)</code></td><td>{entry.reason}</td>
                      <td><code>{entry.allocation_id}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      <section className="sw-dashboard-state" aria-labelledby="v3-referral-settlement-title">
        <p className="sw-overline">OWNER ONLY · V3 REFERRAL PLAN</p>
        <h2 id="v3-referral-settlement-title">إعداد خطة تسوية الإحالات V3</h2>
        <p>هذه العملية تحفظ خطة استحقاقات غير مدفوعة بعد التحقق من الطلب المكتمل وأدلة الإحالة. لا تستهلك احتياطي العمولة، ولا تصرف مكافآت، ولا تحرك عملة حية أو تصدر SWENETR.</p>
        <div className="sw-form-grid">
          <label>معرّف الطلب المكتمل
            <input value={v3SettlementOrderId} onChange={(event) => {
              setV3SettlementOrderId(event.target.value);
              setV3SettlementResult(null);
              setV3SettlementError(null);
            }} maxLength={120} autoComplete="off" />
          </label>
          <label>عبارة التأكيد
            <input value={v3SettlementConfirmation} onChange={(event) => setV3SettlementConfirmation(event.target.value)} autoComplete="off" />
          </label>
          <p>اكتب: إعداد خطة إحالة V3</p>
          <button type="button" disabled={v3SettlementBusy || !v3SettlementOrderId.trim() || v3SettlementConfirmation.trim() !== "إعداد خطة إحالة V3"} onClick={() => void prepareV3ReferralSettlementPlan()}>
            {v3SettlementBusy ? "جارٍ التحقق وحفظ الخطة…" : "إعداد خطة الاستحقاقات المعلّقة"}
          </button>
        </div>
        {v3SettlementError ? <p role="alert">{v3SettlementError}</p> : null}
        {v3SettlementResult ? (v3SettlementResult.ok ? (
          <div role="status">
            <p>{v3SettlementResult.repeated ? "الخطة موجودة مسبقًا وتم التحقق من تطابقها." : "تم حفظ خطة الاستحقاقات والتحقق من قراءتها."}</p>
            <p>معرّف الخطة: <code>{v3SettlementResult.settlementId}</code></p>
            <p>عدد أسطر الخطة: {v3SettlementResult.lineCount} · تحويلات بين المسارين: {v3SettlementResult.transferCount}</p>
            <p>الاحتياطي غير محرر · الصرف غير مفعّل · لا توجد حركة عملة حية.</p>
          </div>
        ) : (
          <p role="alert">{("message" in v3SettlementResult && v3SettlementResult.message) || ("reason" in v3SettlementResult && v3SettlementResult.reason) || "تعذر التحقق من خطة الإحالة."}</p>
        )) : null}
      </section>
    </main>
  );
}
