import { validateAiTaskResult, type AiTaskResult } from "./task-result-contract";

export type AiConversationAnswer =
  | {
      status: "completed";
      locale: "ar" | "en";
      title: string;
      summary: string;
      data?: AiTaskResult["output"];
      evidence: AiTaskResult["evidence"];
      warnings: string[];
    }
  | {
      status: "needs_input" | "blocked" | "failed";
      locale: "ar" | "en";
      title: string;
      message: string;
      warnings: string[];
      evidence: [];
    };

/**
 * Deterministic presentation boundary for validated task results.
 * It does not ask a model to invent narrative: completed data is passed
 * through unchanged from the strict projection; unsafe/internal failure
 * summaries and evidence are not exposed to the end user.
 */
export function buildAiConversationAnswer(
  taskInput: unknown,
  resultInput: unknown,
  locale: "ar" | "en",
): AiConversationAnswer | null {
  const decision = validateAiTaskResult(taskInput, resultInput);
  if (!decision.accepted) return null;
  const result = decision.result;

  if (result.status === "completed") {
    return {
      status: "completed",
      locale,
      title: locale === "ar" ? "تمت معالجة طلبك" : "Your request is complete",
      summary: locale === "ar" ? "تمت قراءة البيانات المطلوبة بنجاح." : "The requested data was read successfully.",
      ...(result.output !== undefined ? { data: result.output } : {}),
      evidence: result.evidence,
      warnings: result.warnings.length > 0
        ? [locale === "ar" ? "توجد ملاحظات أو قيود مرفقة بهذه النتيجة." : "This result includes additional limitations or notes."]
        : [],
    };
  }

  if (result.status === "needs_input") {
    return {
      status: "needs_input",
      locale,
      title: locale === "ar" ? "نحتاج إلى توضيح" : "A clarification is needed",
      message: locale === "ar"
        ? "يرجى تقديم البيانات المطلوبة لاستكمال الطلب."
        : "Please provide the required information to continue.",
      warnings: [],
      evidence: [],
    };
  }

  if (result.status === "blocked") {
    return {
      status: "blocked",
      locale,
      title: locale === "ar" ? "لا يمكن تنفيذ الطلب بهذه الصلاحيات" : "This request is not permitted",
      message: locale === "ar"
        ? "لا تتوفر الصلاحيات أو الشروط اللازمة لهذا الطلب."
        : "The permissions or conditions required for this request are not available.",
      warnings: [],
      evidence: [],
    };
  }

  return {
    status: "failed",
    locale,
    title: locale === "ar" ? "تعذر إكمال الطلب" : "The request could not be completed",
    message: locale === "ar"
      ? "حدثت مشكلة أثناء معالجة الطلب. لم يتم تأكيد أي تغيير."
      : "A processing error occurred. No change was confirmed.",
    warnings: [],
    evidence: [],
  };
}
