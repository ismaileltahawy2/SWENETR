import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  decideHumanAgentEffectApproval,
  listHumanAgentApprovalQueue,
  listMyAgentReviewNotifications,
  listMyAgentTaskReviewInbox,
  markMyAgentReviewNotificationRead,
  readHumanAgentApprovalDetail,
  readMyAgentTaskReviewDetail,
} from "@/lib/api/agent-control-plane.functions";

export const Route = createFileRoute("/agent-approvals")({
  component: HumanAgentApprovalsPage,
});

type QueueResult = Awaited<ReturnType<typeof listHumanAgentApprovalQueue>>;
type QueueItem = QueueResult["items"][number];
type DetailResult = Awaited<ReturnType<typeof readHumanAgentApprovalDetail>>;
type InboxResult = Awaited<ReturnType<typeof listMyAgentReviewNotifications>>;
type InboxItem = InboxResult["notifications"][number];
type TaskReviewResult = Awaited<ReturnType<typeof listMyAgentTaskReviewInbox>>;
type TaskReviewItem = Extract<TaskReviewResult, { status: "available" }>["items"][number];
type TaskReviewDetailResult = Awaited<ReturnType<typeof readMyAgentTaskReviewDetail>>;

function formatTime(epochSeconds: number) {
  return new Intl.DateTimeFormat("ar-EG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(epochSeconds * 1000));
}

function HumanAgentApprovalsPage() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [notifications, setNotifications] = useState<InboxItem[]>([]);
  const [taskReviews, setTaskReviews] = useState<TaskReviewItem[]>([]);
  const [selectedTaskReviewId, setSelectedTaskReviewId] = useState<string | null>(null);
  const [taskReviewDetail, setTaskReviewDetail] = useState<Extract<TaskReviewDetailResult, { status: "available" }>["detail"] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function refreshQueue() {
    const [result, inbox, taskReviewInbox] = await Promise.all([
      listHumanAgentApprovalQueue(),
      listMyAgentReviewNotifications(),
      listMyAgentTaskReviewInbox(),
    ]);
    setItems(result.items);
    setNotifications(inbox.notifications);
    const nextTaskReviews = taskReviewInbox.status === "available" ? [...taskReviewInbox.items] : [];
    setTaskReviews(nextTaskReviews);
    if (taskReviewInbox.status !== "available") {
      setError(taskReviewInbox.status === "conflict"
        ? "تعذر تحميل قائمة المهام المعزولة بسبب تعارض مؤقت في القراءة."
        : taskReviewInbox.status === "not_authorized"
          ? "لا تتوفر صلاحية مراجعة المهام المعزولة لهذا الحساب."
          : "تعذر تحميل قائمة المهام المعزولة بسبب طلب غير صالح.");
    }
    if (selectedTaskReviewId && !nextTaskReviews.some((item) => item.task_id === selectedTaskReviewId)) {
      setSelectedTaskReviewId(null);
      setTaskReviewDetail(null);
    }
    if (selectedId && !result.items.some((item) => item.effect_id === selectedId)) {
      setSelectedId(null);
      setDetail(null);
    }
  }

  async function openTaskReviewDetail(taskId: string) {
    setBusy(true);
    setError(null);
    setSelectedTaskReviewId(taskId);
    setTaskReviewDetail(null);
    try {
      const result = await readMyAgentTaskReviewDetail({ data: { taskId } });
      if (result.status !== "available") {
        setError(result.status === "conflict"
          ? "تعذر تحميل تفاصيل المهمة بسبب تعارض مؤقت في القراءة."
          : "لم تعد تفاصيل هذه المهمة متاحة ضمن صلاحيات المراجعة الحالية.");
        return;
      }
      setTaskReviewDetail(result.detail);
    } catch {
      setError("تعذر تحميل تفاصيل المصالحة للقراءة فقط.");
    } finally {
      setBusy(false);
    }
  }

  async function acknowledgeNotification(notificationId: string) {
    const result = await markMyAgentReviewNotificationRead({
      data: { notificationId },
    });
    if (result.status === "read" || result.status === "already_read") {
      setNotifications((current) => current.map((item) =>
        item.notification_id === notificationId
          ? { ...item, read_at_epoch_seconds: item.read_at_epoch_seconds ?? Math.floor(Date.now() / 1000) }
          : item
      ));
    }
  }

  useEffect(() => {
    let active = true;
    void Promise.all([listHumanAgentApprovalQueue(), listMyAgentReviewNotifications(), listMyAgentTaskReviewInbox()])
      .then(([result, inbox, taskReviewInbox]) => {
        if (active) {
          setItems(result.items);
          setNotifications(inbox.notifications);
          setTaskReviews(taskReviewInbox.status === "available" ? [...taskReviewInbox.items] : []);
          if (taskReviewInbox.status !== "available") {
            setError(taskReviewInbox.status === "conflict"
              ? "تعذر تحميل قائمة المهام المعزولة بسبب تعارض مؤقت في القراءة."
              : taskReviewInbox.status === "not_authorized"
                ? "لا تتوفر صلاحية مراجعة المهام المعزولة لهذا الحساب."
                : "تعذر تحميل قائمة المهام المعزولة بسبب طلب غير صالح.");
          }
        }
      })
      .catch(() => {
        if (active) setError("تعذر تحميل قائمة المراجعة. تحقق من تسجيل الدخول ومنح المراجعة.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function openDetail(effectId: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    setSelectedId(effectId);
    setDetail(null);
    try {
      const result = await readHumanAgentApprovalDetail({ data: { effectId } });
      if (result.status !== "available") {
        setError(result.status === "integrity_error"
          ? "فشل التحقق من سلامة بيانات التأثير؛ تم حجب المحتوى."
          : "لم تعد هذه المهمة متاحة ضمن صلاحيات المراجعة الحالية.");
        return;
      }
      setDetail(result);
    } catch {
      setError("تعذر قراءة تفاصيل التأثير ضمن صلاحياتك الحالية.");
    } finally {
      setBusy(false);
    }
  }

  async function decide(decision: "approved" | "rejected") {
    if (!selectedId || !detail || busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await decideHumanAgentEffectApproval({
        data: {
          effectId: selectedId,
          decision,
          idempotencyKey: crypto.randomUUID(),
        },
      });
      if (result.status === "approved" || result.status === "rejected" ||
          result.status === "already_decided") {
        setMessage(decision === "approved"
          ? "تم تسجيل الموافقة. لم يبدأ أي تنفيذ خارجي."
          : "تم تسجيل الرفض. لن يُسمح ببدء هذا التأثير.");
        setSelectedId(null);
        setDetail(null);
        await refreshQueue();
      } else {
        setError("لم تُقبل المراجعة؛ قد تكون الصلاحية أو المهلة أو حالة المهمة قد تغيرت.");
        await refreshQueue();
      }
    } catch {
      setError("تعذر تسجيل القرار. لم يتم تأكيد أي تغيير.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="sw-page sw-dashboard-page" dir="rtl">
      <header className="sw-nav">
        <a className="sw-brand" href="/">
          <img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" />
        </a>
        <a className="sw-nav-cta" href="/dashboard">لوحة الحساب ↗</a>
      </header>

      <section className="sw-dashboard-state">
        <p className="sw-overline">TENANT-SCOPED HUMAN REVIEW</p>
        <h1>مراجعة <em>مقترحات الوكلاء</em></h1>
        <p>تعرض هذه الصفحة التأثيرات المعلقة الواقعة داخل نطاق التفويض الممنوح لحسابك فقط.</p>
        <p><strong>الموافقة لا تنفذ الإجراء الخارجي.</strong> إنها تسجل قرار المراجعة فقط؛ التنفيذ الخارجي ما زال معطلاً.</p>
        <button type="button" disabled={busy} onClick={() => {
          setLoading(true);
          setError(null);
          void refreshQueue().catch(() => setError("تعذر تحديث قائمة المراجعة."))
            .finally(() => setLoading(false));
        }}>تحديث القائمة</button>
        {loading && <p role="status">جارٍ تحميل الطلبات...</p>}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </section>

      <section className="sw-dashboard-state">
        <h2>صندوق وارد المراجعة ({notifications.filter((item) => item.read_at_epoch_seconds === null).length} غير مقروء)</h2>
        {notifications.length === 0 ? (
          <p>لا توجد إشعارات مراجعة نشطة ضمن تفويضاتك الحالية.</p>
        ) : (
          <div className="sw-table-wrap">
            <table className="sw-data-table">
              <thead><tr><th>الإشعار</th><th>المستأجر</th><th>المورد</th><th>تاريخ الوصول</th><th>الحالة</th><th>فتح</th></tr></thead>
              <tbody>
                {notifications.map((notification) => (
                  <tr key={notification.notification_id}>
                    <td><strong>{notification.title}</strong><p>{notification.message}</p></td>
                    <td>{notification.tenant_id}</td>
                    <td>{notification.resource_type} / {notification.resource_id}</td>
                    <td>{formatTime(notification.created_at_epoch_seconds)}</td>
                    <td>{notification.read_at_epoch_seconds === null ? "جديد" : "مقروء"}</td>
                    <td>
                      <button type="button" disabled={busy} onClick={() => {
                        void acknowledgeNotification(notification.notification_id)
                          .then(() => openDetail(notification.effect_id))
                          .catch(() => setError("تعذر تحديث الإشعار أو فتح المقترح."));
                      }}>فتح المقترح</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="sw-dashboard-state">
        <h2>المهام المعزولة للمراجعة البشرية ({taskReviews.length})</h2>
        <p>هذه قائمة مستقلة عن موافقات التأثيرات الخارجية. تعرض بيانات وصفية محدودة للمهام التي توقفت وتحتاج مراجعة بشرية، وفق التفويض الدقيق والساري لحسابك.</p>
        <p><strong>هذه المرحلة للقراءة فقط.</strong> لا يمكن إنهاء المهمة أو إعادة تشغيلها من هذه الصفحة؛ يلزم أولاً ربط مسار إثبات مستقل لمصالحة الآثار المحتملة.</p>
        {taskReviews.length === 0 ? (
          <p>لا توجد مهام معزولة متاحة ضمن نطاق تفويضاتك الحالية.</p>
        ) : (
          <div className="sw-table-wrap">
            <table className="sw-data-table">
              <thead><tr><th>المهمة</th><th>الوكيل</th><th>القدرة</th><th>المورد</th><th>العملية</th><th>عمر الانتظار</th><th>آخر تحديث</th><th>التفاصيل</th></tr></thead>
              <tbody>
                {taskReviews.map((task) => (
                  <tr key={task.task_id}>
                    <td>{task.task_key}</td>
                    <td>{task.agent_name}</td>
                    <td>{task.capability_key}</td>
                    <td>{task.resource_type} / {task.resource_id}</td>
                    <td>{task.operation}</td>
                    <td>{Math.ceil(task.age_seconds / 60)} دقيقة</td>
                    <td>{formatTime(task.updated_at_epoch_seconds)}</td>
                    <td><button type="button" disabled={busy} onClick={() => void openTaskReviewDetail(task.task_id)}>
                      {selectedTaskReviewId === task.task_id ? "التفاصيل محددة" : "تفاصيل الأدلة"}
                    </button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {taskReviewDetail && (
        <section className="sw-dashboard-state" aria-live="polite">
          <h2>تفاصيل المهمة المعزولة — للقراءة فقط</h2>
          <p><strong>لا يتوفر من هذه الشاشة أي إجراء لإنهاء المهمة أو إعادة تشغيلها أو تغيير حالة القضية.</strong></p>
          <dl className="sw-owner-module-grid">
            <div className="sw-owner-module"><dt>المهمة</dt><dd>{taskReviewDetail.task.taskKey} / {taskReviewDetail.task.taskId}</dd></div>
            <div className="sw-owner-module"><dt>المهمة الأم</dt><dd>{taskReviewDetail.task.missionId}</dd></div>
            <div className="sw-owner-module"><dt>الوكيل</dt><dd>{taskReviewDetail.task.agentName} ({taskReviewDetail.task.agentKey})</dd></div>
            <div className="sw-owner-module"><dt>القدرة</dt><dd>{taskReviewDetail.task.capabilityKey}</dd></div>
            <div className="sw-owner-module"><dt>المورد والعملية</dt><dd>{taskReviewDetail.task.resourceType} / {taskReviewDetail.task.resourceId} — {taskReviewDetail.task.operation}</dd></div>
            <div className="sw-owner-module"><dt>إصدار السياسة</dt><dd>{taskReviewDetail.task.policyVersion}</dd></div>
            <div className="sw-owner-module"><dt>آخر تحديث</dt><dd>{formatTime(taskReviewDetail.task.updatedAtEpochSeconds)}</dd></div>
          </dl>
          {taskReviewDetail.reconciliation === null ? (
            <p role="status">لم تُحفظ لقطة أدلة مصالحة لهذه المهمة بعد.</p>
          ) : (
            <>
              <h3>حالة المصالحة</h3>
              <dl className="sw-owner-module-grid">
                <div className="sw-owner-module"><dt>معرف القضية</dt><dd>{taskReviewDetail.reconciliation.caseId}</dd></div>
                <div className="sw-owner-module"><dt>حالة القضية</dt><dd>{taskReviewDetail.reconciliation.caseStatus}</dd></div>
                <div className="sw-owner-module"><dt>تصنيف الأدلة</dt><dd>{taskReviewDetail.reconciliation.aggregateClassification ?? "غير متاح"}</dd></div>
                <div className="sw-owner-module"><dt>إصدار الأدلة</dt><dd>{taskReviewDetail.reconciliation.evidenceVersion}</dd></div>
                <div className="sw-owner-module"><dt>عدد التأثيرات</dt><dd>{taskReviewDetail.reconciliation.effectCount ?? "—"}</dd></div>
                <div className="sw-owner-module"><dt>محاولات التنفيذ</dt><dd>{taskReviewDetail.reconciliation.attemptCount ?? "—"}</dd></div>
                <div className="sw-owner-module"><dt>أدلة التحقق</dt><dd>{taskReviewDetail.reconciliation.verificationCount ?? "—"}</dd></div>
                <div className="sw-owner-module"><dt>بصمة لقطة الأدلة</dt><dd><code>{taskReviewDetail.reconciliation.evidenceSha256 ?? "غير متاحة"}</code></dd></div>
                <div className="sw-owner-module"><dt>تاريخ حفظ اللقطة</dt><dd>{taskReviewDetail.reconciliation.snapshotCreatedAtEpochSeconds === null ? "لم تُحفظ بعد" : formatTime(taskReviewDetail.reconciliation.snapshotCreatedAtEpochSeconds)}</dd></div>
                <div className="sw-owner-module"><dt>الفترة المرصودة</dt><dd>{taskReviewDetail.reconciliation.observedFromEpochSeconds === null || taskReviewDetail.reconciliation.observedThroughEpochSeconds === null
                  ? "غير متاحة"
                  : formatTime(taskReviewDetail.reconciliation.observedFromEpochSeconds) + " — " + formatTime(taskReviewDetail.reconciliation.observedThroughEpochSeconds)}</dd></div>
              </dl>
              {taskReviewDetail.reconciliation.caseStatus === "ready_for_review" ? (
                <p role="status">الأدلة مصنفة للمراجعة المستقلة. هذه الحالة لا تعني الموافقة أو التنفيذ.</p>
              ) : (
                <p role="alert">القضية ليست جاهزة للمراجعة النهائية؛ لا يمكن اتخاذ قرار من هذه الشاشة.</p>
              )}
              <h3>سجل القضية</h3>
              {taskReviewDetail.reconciliation.events.length === 0 ? (
                <p>لا توجد أحداث مسجلة.</p>
              ) : (
                <ul>
                  {taskReviewDetail.reconciliation.events.map((event, index) => (
                    <li key={event.eventType + ":" + event.createdAtEpochSeconds + ":" + index}>
                      {event.eventType} — {event.reasonCode} — {event.actorType} — {formatTime(event.createdAtEpochSeconds)}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}

      <section className="sw-dashboard-state">
        <h2>طلبات المراجعة المتاحة ({items.length})</h2>
        {items.length === 0 && !loading ? (
          <p>لا توجد طلبات معلقة ضمن نطاق صلاحياتك حالياً.</p>
        ) : (
          <div className="sw-table-wrap">
            <table className="sw-data-table">
              <thead>
                <tr><th>نوع التأثير</th><th>المستأجر</th><th>المورد</th><th>العملية</th><th>انتهاء الصلاحية</th><th>التفاصيل</th></tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.effect_id}>
                    <td>{item.effect_type}</td>
                    <td>{item.tenant_id}</td>
                    <td>{item.resource_type} / {item.resource_id}</td>
                    <td>{item.operation}</td>
                    <td>{formatTime(item.expires_at_epoch_seconds)}</td>
                    <td>
                      <button type="button" disabled={busy} onClick={() => void openDetail(item.effect_id)}>
                        {selectedId === item.effect_id ? "محدد" : "مراجعة"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {detail?.status === "available" && (
        <section className="sw-dashboard-state">
          <h2>تفاصيل التأثير</h2>
          <dl className="sw-owner-module-grid">
            <div className="sw-owner-module"><dt>معرف التأثير</dt><dd>{detail.effect.effectId}</dd></div>
            <div className="sw-owner-module"><dt>نوع التأثير</dt><dd>{detail.effect.effectType}</dd></div>
            <div className="sw-owner-module"><dt>المورد</dt><dd>{detail.effect.resourceType} / {detail.effect.resourceId}</dd></div>
            <div className="sw-owner-module"><dt>العملية</dt><dd>{detail.effect.operation}</dd></div>
            <div className="sw-owner-module"><dt>إصدار السياسة</dt><dd>{detail.effect.policyVersion}</dd></div>
            <div className="sw-owner-module"><dt>ينتهي في</dt><dd>{formatTime(detail.effect.expiresAtEpochSeconds)}</dd></div>
          </dl>
          <h3>محتوى المقترح</h3>
          <pre>{JSON.stringify(detail.effect.payload, null, 2)}</pre>
          <p>بصمة التأثير: <code>{detail.effect.effectSha256}</code></p>
          <p>بصمة المحتوى: <code>{detail.effect.payloadSha256}</code></p>
          <div className="sw-owner-module-grid">
            <button type="button" disabled={busy} onClick={() => void decide("approved")}>اعتماد المقترح</button>
            <button type="button" disabled={busy} onClick={() => void decide("rejected")}>رفض المقترح</button>
          </div>
        </section>
      )}
    </main>
  );
}
