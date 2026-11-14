import { describe, expect, test } from "bun:test";
import { getAiConversationClarificationMessage } from "../src/lib/ai/conversation-clarification";

describe("localized AI conversation clarification", () => {
  test("returns English copy for every clarification reason", () => {
    const reasons = [
      "no_candidate",
      "ambiguous_candidates",
      "low_confidence",
      "role_not_allowed",
      "non_read_capability",
      "resource_required",
      "resource_not_allowed",
    ] as const;
    for (const reason of reasons) {
      const message = getAiConversationClarificationMessage(reason, "en");
      expect(message.length).toBeGreaterThan(10);
      expect(message).toMatch(/^[\x00-\x7F]+$/);
    }
  });

  test("returns Arabic copy for every clarification reason", () => {
    const reasons = [
      "no_candidate",
      "ambiguous_candidates",
      "low_confidence",
      "role_not_allowed",
      "non_read_capability",
      "resource_required",
      "resource_not_allowed",
    ] as const;
    for (const reason of reasons) {
      const message = getAiConversationClarificationMessage(reason, "ar");
      expect(message.length).toBeGreaterThan(10);
      expect(message).toMatch(/[\u0600-\u06FF]/);
    }
  });

  test("uses fixed copy and does not interpolate caller-controlled values", () => {
    expect(getAiConversationClarificationMessage("ambiguous_candidates", "en"))
      .toBe("Your request could mean more than one thing. Please specify whether you mean products, merchants, or your orders.");
  });
});
