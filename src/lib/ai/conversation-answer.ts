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
    let summary = locale === "ar" ? "تمت قراءة البيانات المطلوبة بنجاح." : "The requested data was read successfully.";
    const isOrderTimeline = taskInput && typeof taskInput === "object" &&
      "intent" in taskInput &&
      (taskInput.intent === "orders.customer.timeline.read-own" ||
        taskInput.intent === "orders.merchant.timeline.read-own");
    if (isOrderTimeline && result.output && typeof result.output === "object" &&
        "events" in result.output && Array.isArray(result.output.events)) {
      const events = result.output.events as Array<{ eventType: string; createdAt: string }>;
      const latest = events.reduce<{ eventType: string; createdAt: string } | null>((current, event) => {
        if (!current) return event;
        return Date.parse(event.createdAt) > Date.parse(current.createdAt) ? event : current;
      }, null);
      const labels = locale === "ar"
        ? { created: "تم إنشاء الطلب", accepted: "تم قبول الطلب", fulfilled: "تم إتمام الطلب", cancelled: "تم إلغاء الطلب" }
        : { created: "Order created", accepted: "Order accepted", fulfilled: "Order fulfilled", cancelled: "Order cancelled" };
      summary = latest
        ? (labels[latest.eventType as keyof typeof labels] ?? (locale === "ar" ? "آخر تحديث للطلب مسجل." : "The latest order update is recorded."))
        : (locale === "ar" ? "لا توجد أحداث مسجلة لهذا الطلب حتى الآن." : "No events are recorded for this order yet.");
    }
    const intent = taskInput && typeof taskInput === "object" && "intent" in taskInput
      ? taskInput.intent
      : undefined;
    if (intent === "catalog.public.read" && result.output &&
        typeof result.output === "object" && "products" in result.output &&
        Array.isArray(result.output.products)) {
      const count = result.output.products.length;
      summary = locale === "ar"
        ? `تم العثور على ${count} منتج في الكتالوج العام.`
        : `${count} ${count === 1 ? "product was" : "products were"} found in the public catalog.`;
    } else if (intent === "merchants.public.directory.read" && result.output &&
        typeof result.output === "object" && "merchants" in result.output &&
        Array.isArray(result.output.merchants)) {
      const count = result.output.merchants.length;
      summary = locale === "ar"
        ? `تم العثور على ${count} تاجر في دليل التجار.`
        : `${count} ${count === 1 ? "merchant was" : "merchants were"} found in the merchant directory.`;
    } else if (intent === "platform.public.stats.read" && result.output &&
        typeof result.output === "object" && "stats" in result.output &&
        result.output.stats && typeof result.output.stats === "object") {
      const stats = result.output.stats as { registrations: number; products: number; orders: number; completed: number };
      summary = locale === "ar"
        ? `إحصاءات المنصة: ${stats.registrations} تسجيل، ${stats.products} منتج، ${stats.orders} طلب، منها ${stats.completed} طلب مكتمل.`
        : `Platform statistics: ${stats.registrations} registrations, ${stats.products} products, ${stats.orders} orders, including ${stats.completed} completed.`;
    }
    if (intent === "inventory.merchant.read-own" && Array.isArray(result.output)) {
      const products = result.output as Array<{ stock?: unknown }>;
      const zeroStockCount = products.filter((product) => product &&
        typeof product === "object" && product.stock === 0).length;
      summary = locale === "ar"
        ? `المخزون يحتوي على ${products.length} منتج؛ ${zeroStockCount} منها كميته صفر.`
        : `Inventory contains ${products.length} products; ${zeroStockCount} have zero stock.`;
    } else if (intent === "orders.merchant.read-own" && Array.isArray(result.output)) {
      summary = locale === "ar"
        ? `تم العثور على ${result.output.length} طلب في سجل التاجر.`
        : `${result.output.length} ${result.output.length === 1 ? "order was" : "orders were"} found in the merchant's order history.`;
    } else if (intent === "orders.customer.read-own" && result.output &&
        typeof result.output === "object" && "orders" in result.output &&
        Array.isArray(result.output.orders)) {
      summary = locale === "ar"
        ? `تم العثور على ${result.output.orders.length} طلب في سجل مشترياتك.`
        : `${result.output.orders.length} ${result.output.orders.length === 1 ? "order was" : "orders were"} found in your purchase history.`;
    }
    return {
      status: "completed",
      locale,
      title: locale === "ar" ? "تمت معالجة طلبك" : "Your request is complete",
      summary,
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
