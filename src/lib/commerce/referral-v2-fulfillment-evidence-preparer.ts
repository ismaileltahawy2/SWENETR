import { loadReferralV2FulfillmentEvidence } from "./referral-v2-fulfillment-evidence-loader";
import type { RegistrationTreeRuleVersion } from "./registration-referral-weighting";

type ReferralV2EvidencePlan = Awaited<ReturnType<typeof loadReferralV2FulfillmentEvidence>>;
type ReferralV2EvidenceDb = Parameters<typeof loadReferralV2FulfillmentEvidence>[0];

/**
 * Resolve the optional V2 fulfillment evidence before any financial statements
 * are prepared. Missing identity or incomplete evidence fails closed.
 */
export async function prepareReferralV2FulfillmentEvidence(input: {
  db: ReferralV2EvidenceDb;
  enabled: boolean;
  policyVersion: string;
  orderId: string;
  allocationId: string;
  merchantId: string;
  customerId: string | null;
  treeRuleVersion: RegistrationTreeRuleVersion;
}): Promise<
  | { ok: true; evidence: ReferralV2EvidencePlan }
  | { ok: false; message: string }
> {
  if (!input.enabled || input.policyVersion !== "referral-distribution-v2-dual-vertical-independent-channels") {
    return { ok: true, evidence: null };
  }

  if (!input.customerId) {
    return {
      ok: false,
      message: "لا يمكن تثبيت لقطة الإحالة الرأسية لهذا الطلب دون هوية عميل موثقة؛ لم تُنشأ قيود مالية.",
    };
  }

  try {
    const evidence = await loadReferralV2FulfillmentEvidence(input.db, {
      orderId: input.orderId,
      allocationId: input.allocationId,
      merchantId: input.merchantId,
      customerId: input.customerId,
      actorId: input.merchantId,
      treeRuleVersion: input.treeRuleVersion,
    });
    if (!evidence) {
      return {
        ok: false,
        message: "تعذر تثبيت أدلة مساري الإحالة الرأسية وحارس ثباتها وقت إتمام الطلب؛ أوقفنا العملية دون إنشاء قيود مالية.",
      };
    }
    return { ok: true, evidence };
  } catch {
    return {
      ok: false,
      message: "تعذر قراءة أدلة الإحالة الرأسية وقت إتمام الطلب؛ أوقفنا العملية دون إنشاء قيود مالية.",
    };
  }
}
