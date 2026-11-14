import { describe, expect, test } from "bun:test";
import { buildAiConversationAnswer } from "../src/lib/ai/conversation-answer";

const base = {
  schemaVersion: 1 as const,
  taskId: "11111111-1111-4111-8111-111111111111",
  tenantId: "customer-1",
  summary: "تم استرجاع منتجين من الكتالوج العام.",
  evidence: [{ resourceType: "public_catalog_product", resourceId: "catalog" }],
  warnings: [],
  producedAt: "2026-11-14T09:00:00.000Z",
  sideEffectsPerformed: false as const,
};

describe("evidence-bound conversation answer composer", () => {
  test("passes through only the validated specialist projection and evidence", () => {
    const output = { products: [{ id: "p-1", title: "Book", priceMinor: 1200 }] };
    expect(buildAiConversationAnswer({
      ...base, status: "completed", output,
    }, "ar")).toEqual({
      status: "completed",
      locale: "ar",
      title: "تمت معالجة طلبك",
      summary: base.summary,
      data: output,
      evidence: base.evidence,
      warnings: [],
    });
  });

  test("does not expose arbitrary warning text in the user-facing answer", () => {
    const answer = buildAiConversationAnswer({
      ...base,
      status: "completed",
      warnings: ["internal SQL: SELECT * FROM users; secret token"],
    }, "en");
    expect(answer).toMatchObject({
      status: "completed",
      warnings: ["This result includes additional limitations or notes."],
    });
    expect(JSON.stringify(answer)).not.toContain("SELECT * FROM users");
    expect(JSON.stringify(answer)).not.toContain("secret token");
  });

  test("renders clarification requests without evidence or data", () => {
    expect(buildAiConversationAnswer({
      ...base,
      status: "needs_input",
      summary: "من فضلك حدد رقم الطلب.",
      evidence: [],
    }, "ar")).toEqual({
      status: "needs_input",
      locale: "ar",
      title: "نحتاج إلى توضيح",
      message: "من فضلك حدد رقم الطلب.",
      warnings: [],
      evidence: [],
    });
  });

  test("uses safe localized messages for blocked and failed outcomes", () => {
    const blocked = buildAiConversationAnswer({
      ...base, status: "blocked", summary: "internal authorization stack trace",
    }, "en");
    expect(blocked).toMatchObject({
      status: "blocked",
      message: "The permissions or conditions required for this request are not available.",
      evidence: [],
    });
    expect(JSON.stringify(blocked)).not.toContain("stack trace");

    const failed = buildAiConversationAnswer({
      ...base, status: "failed", summary: "private database exception",
    }, "ar");
    expect(failed).toMatchObject({
      status: "failed",
      message: "حدثت مشكلة أثناء معالجة الطلب. لم يتم تأكيد أي تغيير.",
      evidence: [],
    });
    expect(JSON.stringify(failed)).not.toContain("private database exception");
  });

  test("rejects malformed result envelopes and side-effect claims", () => {
    expect(buildAiConversationAnswer({
      ...base, status: "completed", sideEffectsPerformed: true,
    }, "en")).toBeNull();
    expect(buildAiConversationAnswer({
      ...base, status: "completed", output: { customerPhone: "01000000000" },
    }, "en")).toBeNull();
  });
});
