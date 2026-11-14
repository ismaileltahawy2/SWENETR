import { describe, expect, test } from "bun:test";
import {
  defaultAiConversationIntentClassifier,
  DeterministicAiConversationIntentClassifier,
  type AiConversationIntentClassifier,
} from "../src/lib/ai/conversation-intent-classifier";

describe("server-side conversation intent classifier port", () => {
  test("exposes an async classifier contract independent of the provider", async () => {
    const classifier: AiConversationIntentClassifier =
      new DeterministicAiConversationIntentClassifier();
    await expect(classifier.classify({
      message: "اعرض المنتجات",
      authenticatedRole: "customer",
    })).resolves.toEqual({
      candidates: [{ capabilityId: "catalog.public.read", confidence: 0.92 }],
    });
  });

  test("uses the deterministic zero-cost implementation by default", async () => {
    await expect(defaultAiConversationIntentClassifier.classify({
      message: "Show my orders",
      authenticatedRole: "merchant",
    })).resolves.toEqual({
      candidates: [{ capabilityId: "orders.merchant.read-own", confidence: 0.92 }],
    });
  });

  test("does not accept actor identity or tenant scope as classifier input", async () => {
    const classifier: AiConversationIntentClassifier =
      defaultAiConversationIntentClassifier;
    const result = await classifier.classify({
      message: "اعرض المنتجات",
      authenticatedRole: "customer",
    });
    expect(result).toEqual({
      candidates: [{ capabilityId: "catalog.public.read", confidence: 0.92 }],
    });
    expect(result).not.toHaveProperty("actorId");
    expect(result).not.toHaveProperty("tenantId");
  });
});
