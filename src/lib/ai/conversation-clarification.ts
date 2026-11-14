import type { IntentResolution } from "./conversation-request-contract";

type ClarificationReason = Extract<IntentResolution, { status: "clarification_required" }>["reason"];

/** Fixed, localized clarification copy; never interpolates model or user-controlled diagnostics. */
export function getAiConversationClarificationMessage(
  reason: ClarificationReason,
  locale: "ar" | "en",
): string {
  const messages = {
    ar: {
      no_candidate: "لم أتمكن من تحديد المطلوب بدقة. وضّح ما تريد الاطلاع عليه.",
      ambiguous_candidates: "الطلب يحتمل أكثر من معنى. حدّد هل تقصد المنتجات أم التجار أم طلباتك.",
      low_confidence: "أحتاج إلى توضيح إضافي قبل اختيار البيانات الصحيحة.",
      role_not_allowed: "هذا النوع من البيانات غير متاح للدور الحالي.",
      non_read_capability: "هذا المسار غير متاح ضمن عمليات القراءة الآمنة.",
      resource_required: "أرسل رقم الطلب حتى أتحقق من حالته.",
      resource_not_allowed: "تعذر استخدام معرّف المورد مع هذا النوع من الطلبات. أعد صياغة طلبك دون رقم إضافي.",
    },
    en: {
      no_candidate: "I couldn't identify the requested information. Please clarify what you want to view.",
      ambiguous_candidates: "Your request could mean more than one thing. Please specify whether you mean products, merchants, or your orders.",
      low_confidence: "Please clarify your request before I select the data to retrieve.",
      role_not_allowed: "This information is not available for the current account role.",
      non_read_capability: "This operation is not available through the safe read-only assistant.",
      resource_required: "Provide the order ID so I can check its status.",
      resource_not_allowed: "This request does not accept an additional resource ID. Please rephrase it without one.",
    },
  } as const;
  return messages[locale][reason];
}
