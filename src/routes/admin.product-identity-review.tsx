import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  adjudicateCanonicalProductIdentityDuplicate,
  getCanonicalIdentityAssociationLedgerEvidence,
  getCanonicalIdentityReviewerRoster,
  getCanonicalProductIdentityDuplicateCaseHistory,
  getCanonicalProductIdentityDuplicateImpactQueue,
  getCanonicalProductIdentityLifecycle,
  recordCanonicalIdentityDuplicateDisposition,
  setCanonicalIdentityReviewerAuthorization,
  submitCanonicalIdentityDuplicateCandidate,
} from "@/lib/api/commerce.functions";

export const Route = createFileRoute("/admin/product-identity-review")({
  component: AdminProductIdentityReviewPage,
});

type LifecycleResult = Awaited<ReturnType<typeof getCanonicalProductIdentityLifecycle>>;
type Lifecycle = Extract<LifecycleResult, { ok: true }>;
type ImpactResult = Awaited<ReturnType<typeof getCanonicalProductIdentityDuplicateImpactQueue>>;
type Impact = Extract<ImpactResult, { ok: true }>;
type EvidenceResult = Awaited<ReturnType<typeof getCanonicalIdentityAssociationLedgerEvidence>>;
type Evidence = Extract<EvidenceResult, { ok: true }>;
type ReviewerRosterResult = Awaited<ReturnType<typeof getCanonicalIdentityReviewerRoster>>;
type ReviewerRoster = Extract<ReviewerRosterResult, { ok: true }>;
type CaseHistoryResult = Awaited<ReturnType<typeof getCanonicalProductIdentityDuplicateCaseHistory>>;
type CaseHistory = Extract<CaseHistoryResult, { ok: true }>;

function AdminProductIdentityReviewPage() {
  const [lifecycle, setLifecycle] = useState<Lifecycle | null>(null);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [reviewerRoster, setReviewerRoster] = useState<ReviewerRoster | null>(null);
  const [caseHistory, setCaseHistory] = useState<CaseHistory | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState("");
  const [evidenceIdentityId, setEvidenceIdentityId] = useState("");
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [firstIdentityId, setFirstIdentityId] = useState("");
  const [secondIdentityId, setSecondIdentityId] = useState("");
  const [candidateReason, setCandidateReason] = useState("");
  const [reviewerUserId, setReviewerUserId] = useState("");
  const [reviewerAction, setReviewerAction] = useState<"grant" | "revoke">("grant");
  const [reviewerReason, setReviewerReason] = useState("");
  const [reviewerKey, setReviewerKey] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<"duplicate_confirmed" | "not_duplicate" | "insufficient_evidence">("insufficient_evidence");
  const [adjudicationReason, setAdjudicationReason] = useState("");
  const [adjudicationKey, setAdjudicationKey] = useState<string | null>(null);
  const [disposition, setDisposition] = useState<"close_no_change" | "request_more_evidence" | "requires_separate_migration">("request_more_evidence");
  const [dispositionReason, setDispositionReason] = useState("");
  const [message, setMessage] = useState("جارٍ تحميل بيانات مراجعة الهوية…");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setMessage("جارٍ تحديث سجل الهوية وقائمة الحالات…");
    try {
      const [lifecycleResult, impactResult, reviewerResult] = await Promise.all([
        getCanonicalProductIdentityLifecycle(),
        getCanonicalProductIdentityDuplicateImpactQueue(),
        getCanonicalIdentityReviewerRoster(),
      ]);
      setLifecycle(lifecycleResult.ok ? lifecycleResult : null);
      setImpact(impactResult.ok ? impactResult : null);
      setReviewerRoster(reviewerResult.ok ? reviewerResult : null);
      if (impactResult.ok) {
        setSelectedCandidateId((current) =>
          current && impactResult.rows.some((row) => row.candidate_id === current)
            ? current
            : impactResult.rows[0]?.candidate_id ?? "",
        );
        setMessage(lifecycleResult.ok
          ? "تم تحميل سجل الهوية وقائمة أثر الحالات."
          : "تم تحميل قائمة الحالات بصلاحية المراجع؛ سجل دورة الحياة الكامل متاح لمالك المشروع فقط.");
      } else {
        setMessage(impactResult.message);
      }
    } catch {
      setMessage("تعذر تحميل بيانات مراجعة الهوية. لم يتم تنفيذ أي تغيير.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selectedCase = impact?.rows.find((row) => row.candidate_id === selectedCandidateId) ?? null;
  const fieldStyle = { width: "100%", padding: 10, border: "1px solid currentColor", borderRadius: 8, background: "transparent", color: "inherit" };
  const panelStyle = { padding: 20, border: "1px solid currentColor", borderRadius: 14, display: "grid", gap: 12 } as const;

  async function submitCandidate() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await submitCanonicalIdentityDuplicateCandidate({
        data: { firstIdentityId, secondIdentityId, reason: candidateReason },
      });
      setMessage(result.message);
      if (result.ok) {
        setFirstIdentityId("");
        setSecondIdentityId("");
        setCandidateReason("");
        await refresh();
        setMessage(result.message);
      }
    } catch {
      setMessage("تعذر تأكيد تسجيل البلاغ. حدّث القائمة قبل إعادة المحاولة لتجنب تكرار الطلب.");
    } finally {
      setBusy(false);
    }
  }

  async function changeReviewerAuthorization() {
    if (busy) return;
    const key = reviewerKey ?? crypto.randomUUID();
    setReviewerKey(key);
    setBusy(true);
    setMessage("");
    try {
      const result = await setCanonicalIdentityReviewerAuthorization({
        data: { reviewerUserId, action: reviewerAction, reason: reviewerReason, idempotencyKey: key },
      });
      setMessage(result.ok
        ? (result.replayed ? "تم تأكيد العملية السابقة بنفس مفتاح التكرار." : "تم تسجيل حدث صلاحية المراجع.")
        : result.message);
      if (result.ok) {
        setReviewerKey(null);
        setReviewerReason("");
        await refresh();
        setMessage(result.replayed ? "تم تأكيد العملية السابقة بنفس مفتاح التكرار." : "تم تسجيل حدث صلاحية المراجع.");
      }
    } catch {
      setMessage("لم يصل تأكيد العملية. أعد المحاولة بالبيانات نفسها حتى يُحسم المفتاح المحفوظ.");
    } finally {
      setBusy(false);
    }
  }

  async function adjudicate() {
    if (!selectedCase || busy) return;
    const key = adjudicationKey ?? crypto.randomUUID();
    setAdjudicationKey(key);
    setBusy(true);
    setMessage("");
    try {
      const result = await adjudicateCanonicalProductIdentityDuplicate({
        data: {
          candidateId: selectedCase.candidate_id,
          outcome,
          rationale: adjudicationReason,
          idempotencyKey: key,
        },
      });
      setMessage(result.ok
        ? (result.replayed ? "تم تأكيد قرار التحكيم السابق." : "تم حفظ قرار التحكيم كدليل مستقل.")
        : result.message);
      if (result.ok) {
        setAdjudicationKey(null);
        setAdjudicationReason("");
        await refresh();
        setMessage(result.replayed ? "تم تأكيد قرار التحكيم السابق." : "تم حفظ قرار التحكيم كدليل مستقل.");
      }
    } catch {
      setMessage("لم يصل تأكيد قرار التحكيم. أعد المحاولة بالمفتاح نفسه ولا تنشئ قرارًا جديدًا.");
    } finally {
      setBusy(false);
    }
  }

  async function recordDisposition() {
    if (!selectedCase?.latest_adjudication_id || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await recordCanonicalIdentityDuplicateDisposition({
        data: {
          candidateId: selectedCase.candidate_id,
          adjudicationId: selectedCase.latest_adjudication_id,
          disposition,
          rationale: dispositionReason,
        },
      });
      setMessage(result.message);
      if (result.ok) {
        setDispositionReason("");
        await refresh();
        setMessage(result.message);
      }
    } catch {
      setMessage("تعذر تأكيد مسار المعالجة. حدّث القائمة قبل أي محاولة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  async function loadCaseHistory(candidateId: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await getCanonicalProductIdentityDuplicateCaseHistory({ data: { candidateId } });
      setCaseHistory(result.ok ? result : null);
      setMessage(result.ok ? "تم تحميل السجل التاريخي append-only للبلاغ." : result.message);
    } catch {
      setCaseHistory(null);
      setMessage("تعذر تحميل السجل التاريخي للبلاغ.");
    } finally {
      setBusy(false);
    }
  }

  async function loadAssociationEvidence(canonicalProductId: string) {
    if (!selectedCase || busy) return;
    setEvidenceIdentityId(canonicalProductId);
    setBusy(true);
    setMessage("");
    try {
      const result = await getCanonicalIdentityAssociationLedgerEvidence({
        data: { candidateId: selectedCase.candidate_id, canonicalProductId },
      });
      setEvidence(result.ok ? result : null);
      setMessage(result.ok
        ? "تم تحميل أدلة Association المحدودة لهذه الهوية. الأرقام ليست أرصدة تسوية."
        : result.message);
    } catch {
      setEvidence(null);
      setMessage("تعذر تحميل أدلة Association.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="sw-page" dir="rtl" style={{ minHeight: "100vh", padding: "28px 16px" }}>
      <section style={{ width: "min(100%, 1180px)", margin: "0 auto", display: "grid", gap: 18 }}>
        <header>
          <p className="sw-overline">SWENETR / PRODUCT IDENTITY GOVERNANCE</p>
          <h1 style={{ margin: "8px 0" }}>مراجعة هوية المنتج والتكرار</h1>
          <p style={{ opacity: 0.72 }}>بلاغات مستقلة، تحكيم، صلاحيات مراجعين، ومسارات معالجة موثقة. هذه الصفحة لا تدمج المنتجات ولا تعدّل الطلبات أو الدفاتر المالية.</p>
          <nav style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            <a href="/admin/ai-tasks">مركز مهام الذكاء الاصطناعي</a>
            <button type="button" onClick={() => void refresh()} disabled={busy}>تحديث البيانات</button>
          </nav>
        </header>

        <p role="status" aria-live="polite">{message}</p>

        {impact && (
          <section style={panelStyle}>
            <h2>ملخص الحالات</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))", gap: 10 }}>
              {[
                ["إجمالي البلاغات", impact.summary?.candidate_count ?? 0],
                ["بانتظار التحكيم", impact.summary?.awaiting_review_count ?? 0],
                ["تكرار مؤكد", impact.summary?.confirmed_duplicate_count ?? 0],
                ["ليس تكرارًا", impact.summary?.not_duplicate_count ?? 0],
                ["أدلة غير كافية", impact.summary?.insufficient_evidence_count ?? 0],
                ["بانتظار مسار معالجة", impact.summary?.awaiting_disposition_count ?? 0],
              ].map(([label, value]) => (
                <div key={String(label)} style={{ padding: 12, border: "1px solid currentColor", borderRadius: 10 }}>
                  <div style={{ opacity: 0.68, fontSize: 13 }}>{label}</div>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <p style={{ fontSize: 13, opacity: 0.7 }}>القائمة محدودة بأحدث 100 حالة، ولا تعرض بيانات اتصال شخصية.</p>
          </section>
        )}

        {lifecycle && (
          <section style={panelStyle}>
            <h2>تسجيل بلاغ تكرار جديد</h2>
            <p style={{ margin: 0, opacity: 0.7 }}>اختر هويتين موجودتين من سجل الهوية. لا يؤدي البلاغ إلى دمج أو إعادة إسناد.</p>
            <label>الهوية الأولى
              <select value={firstIdentityId} onChange={(event) => setFirstIdentityId(event.target.value)} style={fieldStyle}>
                <option value="">اختر هوية</option>
                {lifecycle.rows.map((identity) => <option key={identity.id} value={identity.id}>{identity.brand} {identity.model} · {identity.id}</option>)}
              </select>
            </label>
            <label>الهوية الثانية
              <select value={secondIdentityId} onChange={(event) => setSecondIdentityId(event.target.value)} style={fieldStyle}>
                <option value="">اختر هوية</option>
                {lifecycle.rows.map((identity) => <option key={identity.id} value={identity.id}>{identity.brand} {identity.model} · {identity.id}</option>)}
              </select>
            </label>
            <label>سبب الاشتباه
              <textarea value={candidateReason} onChange={(event) => setCandidateReason(event.target.value)} minLength={10} maxLength={1000} rows={3} style={fieldStyle} />
            </label>
            <button type="button" disabled={busy || !firstIdentityId || !secondIdentityId || firstIdentityId === secondIdentityId || candidateReason.trim().length < 10} onClick={() => void submitCandidate()}>تسجيل البلاغ للمراجعة</button>
          </section>
        )}

        {lifecycle && (
          <section style={panelStyle}>
            <h2>تفويض مراجع مستقل</h2>
            <p style={{ margin: 0, opacity: 0.7 }}>مالك المشروع المخوّل فقط يستطيع تسجيل المنح أو الإلغاء. كل تغيير حدث مستقل لا يمحو التاريخ.</p>
            <label>معرّف حساب المراجع
              <input value={reviewerUserId} onChange={(event) => { setReviewerUserId(event.target.value); setReviewerKey(null); }} style={fieldStyle} />
            </label>
            <label>العملية
              <select value={reviewerAction} onChange={(event) => { setReviewerAction(event.target.value as "grant" | "revoke"); setReviewerKey(null); }} style={fieldStyle}>
                <option value="grant">منح صلاحية</option>
                <option value="revoke">إلغاء صلاحية</option>
              </select>
            </label>
            <label>السبب
              <textarea value={reviewerReason} onChange={(event) => { setReviewerReason(event.target.value); setReviewerKey(null); }} minLength={10} maxLength={1000} rows={3} style={fieldStyle} />
            </label>
            <button type="button" disabled={busy || !reviewerUserId.trim() || reviewerReason.trim().length < 10} onClick={() => void changeReviewerAuthorization()}>تسجيل حدث الصلاحية</button>
          </section>
        )}

        {reviewerRoster && (
          <section style={panelStyle}>
            <h2>سجل صلاحيات المراجعين</h2>
            <p>آخر حدث محفوظ لكل حساب؛ المنح والإلغاء محفوظان كسجل تاريخي غير قابل للتعديل.</p>
            {reviewerRoster.rows.length === 0 ? <p>لم تُسجل صلاحيات مراجعين بعد.</p> : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 680 }}>
                  <thead><tr>{["الحساب","الحالة الحالية","السبب","آخر تحديث"].map((label) => <th key={label} scope="col" style={{ textAlign: "right", padding: 8 }}>{label}</th>)}</tr></thead>
                  <tbody>{reviewerRoster.rows.map((reviewer) => (
                    <tr key={reviewer.reviewer_user_id}>
                      <td style={{ padding: 8, borderTop: "1px solid currentColor" }}>{reviewer.reviewer_user_id}</td>
                      <td style={{ padding: 8, borderTop: "1px solid currentColor" }}>{reviewer.action === "grant" ? "مفوّض" : "ملغاة"}</td>
                      <td style={{ padding: 8, borderTop: "1px solid currentColor" }}>{reviewer.reason}</td>
                      <td style={{ padding: 8, borderTop: "1px solid currentColor" }}>{new Date(reviewer.created_at).toLocaleString("ar-EG")}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {impact && (
          <section style={panelStyle}>
            <h2>قائمة الحالات والتحكيم</h2>
            {impact.rows.length === 0 ? <p>لا توجد بلاغات مسجلة.</p> : (
              <>
                <label>الحالة
                  <select value={selectedCandidateId} onChange={(event) => { setSelectedCandidateId(event.target.value); setEvidence(null); setCaseHistory(null); }} style={fieldStyle}>
                    {impact.rows.map((row) => (
                      <option key={row.candidate_id} value={row.candidate_id}>
                        {row.identity_a_canonical_key} ↔ {row.identity_b_canonical_key} · {row.latest_outcome ?? "بانتظار التحكيم"}
                      </option>
                    ))}
                  </select>
                </label>
                {selectedCase && (
                  <article style={{ border: "1px solid currentColor", borderRadius: 10, padding: 14, display: "grid", gap: 10 }}>
                    <div><strong>مقدم البلاغ:</strong> {selectedCase.submitted_by_user_id}</div>
                    <div><strong>سبب البلاغ:</strong> {selectedCase.candidate_reason}</div>
                    <div><strong>الهوية A:</strong> {selectedCase.identity_a_canonical_key} · المنتجات {selectedCase.identity_a_product_reference_count} · الطلبات {selectedCase.identity_a_order_reference_count}</div>
                    <div><strong>حالة السماح بإدراج منتجات جديدة A:</strong> {selectedCase.identity_a_admission_state ?? "غير متاح"}</div>
                    <div><strong>الهوية B:</strong> {selectedCase.identity_b_canonical_key} · المنتجات {selectedCase.identity_b_product_reference_count} · الطلبات {selectedCase.identity_b_order_reference_count}</div>
                    <div><strong>حالة السماح بإدراج منتجات جديدة B:</strong> {selectedCase.identity_b_admission_state ?? "غير متاح"}</div>
                    <div><strong>آخر تحكيم:</strong> {selectedCase.latest_outcome ?? "لم يُحسم بعد"} {selectedCase.latest_rationale ? "— " + selectedCase.latest_rationale : ""}</div>
                    <div><strong>مسار المعالجة:</strong> {selectedCase.disposition ?? "لم يُسجل"}</div>

                    {(!selectedCase.latest_adjudication_id || Boolean(selectedCase.latest_disposition_id)) && (
                      <div style={{ display: "grid", gap: 10, borderTop: "1px solid currentColor", paddingTop: 12 }}>
                        <h3>{selectedCase.latest_adjudication_id ? "قرار تحكيم متابعة جديد" : "قرار المراجع المستقل"}</h3>
                        <label>النتيجة
                          <select value={outcome} onChange={(event) => { setOutcome(event.target.value as typeof outcome); setAdjudicationKey(null); }} style={fieldStyle}>
                            <option value="duplicate_confirmed">تكرار مؤكد</option>
                            <option value="not_duplicate">ليس تكرارًا</option>
                            <option value="insufficient_evidence">أدلة غير كافية</option>
                          </select>
                        </label>
                        <label>التسبيب
                          <textarea value={adjudicationReason} onChange={(event) => { setAdjudicationReason(event.target.value); setAdjudicationKey(null); }} minLength={10} maxLength={2000} rows={3} style={fieldStyle} />
                        </label>
                        <button type="button" disabled={busy || adjudicationReason.trim().length < 10} onClick={() => void adjudicate()}>حفظ قرار التحكيم</button>
                      </div>
                    )}

                    {selectedCase.latest_adjudication_id && !selectedCase.latest_disposition_id && (
                      <div style={{ display: "grid", gap: 10, borderTop: "1px solid currentColor", paddingTop: 12 }}>
                        <h3>مسار معالجة مستقل</h3>
                        <label>المسار
                          <select value={disposition} onChange={(event) => setDisposition(event.target.value as typeof disposition)} style={fieldStyle}>
                            <option value="close_no_change">إغلاق دون تغيير</option>
                            <option value="request_more_evidence">طلب أدلة إضافية</option>
                            <option value="requires_separate_migration">إحالة إلى ترحيل منفصل (للتكرار المؤكد فقط)</option>
                          </select>
                        </label>
                        <label>التسبيب
                          <textarea value={dispositionReason} onChange={(event) => setDispositionReason(event.target.value)} minLength={10} maxLength={2000} rows={3} style={fieldStyle} />
                        </label>
                        <button type="button" disabled={busy || dispositionReason.trim().length < 10 || (disposition === "requires_separate_migration" && selectedCase.latest_outcome !== "duplicate_confirmed")} onClick={() => void recordDisposition()}>حفظ مسار المعالجة</button>
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", borderTop: "1px solid currentColor", paddingTop: 12 }}>
                      <button type="button" disabled={busy} onClick={() => void loadCaseHistory(selectedCase.candidate_id)}>عرض السجل التاريخي الكامل</button>
                      <button type="button" disabled={busy} onClick={() => void loadAssociationEvidence(selectedCase.identity_a_id)}>أدلة Association للهوية A</button>
                      <button type="button" disabled={busy} onClick={() => void loadAssociationEvidence(selectedCase.identity_b_id)}>أدلة Association للهوية B</button>
                    </div>
                  </article>
                )}
              </>
            )}
          </section>
        )}

        {caseHistory && (
          <section style={panelStyle}>
            <h2>السجل التاريخي الكامل للبلاغ</h2>
            <p>البلاغ: {caseHistory.candidate.id} · مقدم البلاغ: {caseHistory.candidate.submitted_by_user_id} · {new Date(caseHistory.candidate.created_at).toLocaleString("ar-EG")}</p>
            <p>السبب الأصلي: {caseHistory.candidate.reason}</p>
            <p>الهوية A: {caseHistory.candidate.identity_a_id} · الهوية B: {caseHistory.candidate.identity_b_id}</p>
            <p>قرارات التحكيم: {caseHistory.adjudicationTotal} · مسارات المعالجة: {caseHistory.dispositionTotal} · حد كل دفتر: {caseHistory.limitPerLedger}</p>
            {caseHistory.truncated && <p role="status">السجل التاريخي مقتطع عند الحد الأقصى؛ لا يُعرض على أنه كامل.</p>}
            <h3>قرارات التحكيم</h3>
            {caseHistory.adjudications.map((event) => (
              <article key={event.id} style={{ borderTop: "1px solid currentColor", padding: "10px 0" }}>
                <strong>{event.outcome}</strong>
                <div>المراجع: {event.reviewer_user_id} · {new Date(event.created_at).toLocaleString("ar-EG")}</div>
                <p>{event.rationale}</p>
                <small>{event.id}</small>
              </article>
            ))}
            <h3>مسارات المعالجة</h3>
            {caseHistory.dispositions.map((event) => (
              <article key={event.id} style={{ borderTop: "1px solid currentColor", padding: "10px 0" }}>
                <strong>{event.disposition}</strong>
                <div>المراجع: {event.reviewer_user_id} · {new Date(event.created_at).toLocaleString("ar-EG")}</div>
                <div>قرار التحكيم المرتبط: {event.adjudication_id}</div>
                <p>{event.rationale}</p>
                <small>{event.id}</small>
              </article>
            ))}
            <p>هذا سجل أدلة غير قابل للتعديل؛ لا ينفذ دمجًا ولا تعديلًا للمنتجات أو الطلبات أو الأرصدة.</p>
          </section>
        )}

        {evidence && (
          <section style={panelStyle}>
            <h2>أدلة دفتر Association</h2>
            <p>الهوية: {evidenceIdentityId} · السجلات: {evidence.total} · الحد: {evidence.limit}</p>
            <p>مقتطفات دفتر مصدرية غير شخصية. هذه الأدلة ليست أرصدة تسوية، ولا تشمل دفتر التصحيحات المرتبطة، ولا تسمح بصرف أو نقل أموال.</p>
            {evidence.truncated ? <p>النتائج مقتطعة؛ لا يتم عرض مصالحة جزئية على أنها مكتملة.</p> : (
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 420, overflow: "auto" }}>{JSON.stringify(evidence.reconciliation, null, 2)}</pre>
            )}
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 420, overflow: "auto" }}>{JSON.stringify(evidence.rows, null, 2)}</pre>
          </section>
        )}

        {lifecycle && (
          <section style={panelStyle}>
            <h2>دورة حياة الهوية</h2>
            <p>المعروض: {lifecycle.rows.length} من حد أقصى 250 سجلًا.</p>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
                <thead><tr>{["الهوية","التحقق","المنتجات","الطلبات","الحالة"].map((label) => <th key={label} scope="col" style={{ textAlign: "right", padding: 8 }}>{label}</th>)}</tr></thead>
                <tbody>{lifecycle.rows.map((identity) => (
                  <tr key={identity.id}>
                    <td style={{ padding: 8, borderTop: "1px solid currentColor" }}>{identity.brand} {identity.model}<div style={{ fontSize: 12, opacity: 0.65 }}>{identity.id}</div></td>
                    <td style={{ padding: 8, borderTop: "1px solid currentColor" }}>{identity.verification_status}</td>
                    <td style={{ padding: 8, borderTop: "1px solid currentColor" }}>{identity.product_reference_count}</td>
                    <td style={{ padding: 8, borderTop: "1px solid currentColor" }}>{identity.order_reference_count}</td>
                    <td style={{ padding: 8, borderTop: "1px solid currentColor" }}>{identity.lifecycle_state}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        )}
      </section>
    </main>
  );
}
