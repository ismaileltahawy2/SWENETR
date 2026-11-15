import { expect, test } from "bun:test";
import { createMissionChildEffectContract, hashMissionChildEffectPayload } from "../src/lib/ai/mission-child-effect-journal";

test("same logical external effect has a stable idempotency key", () => {
  const input = {
    taskId: "task-1", agentId: "order-agent", attempt: 2, effectName: "create-order",
  };
  const first = createMissionChildEffectContract(input, "provider_keyed");
  const afterRestart = createMissionChildEffectContract({ ...input }, "provider_keyed");
  expect(first?.idempotencyKey).toBe(afterRestart?.idempotencyKey);
  expect(first?.retryMode).toBe("provider_keyed");
});

test("different attempts and effect names have distinct idempotency keys", () => {
  const base = { taskId: "task-1", agentId: "order-agent", attempt: 2 };
  const first = createMissionChildEffectContract({ ...base, effectName: "create-order" }, "manual_no_retry");
  const nextAttempt = createMissionChildEffectContract({ ...base, attempt: 3, effectName: "create-order" }, "manual_no_retry");
  const anotherEffect = createMissionChildEffectContract({ ...base, effectName: "send-receipt" }, "manual_no_retry");
  expect(first?.idempotencyKey).not.toBe(nextAttempt?.idempotencyKey);
  expect(first?.idempotencyKey).not.toBe(anotherEffect?.idempotencyKey);
});

test("invalid effect identities fail closed", () => {
  expect(createMissionChildEffectContract({
    taskId: "", agentId: "order-agent", attempt: 1, effectName: "create-order",
  }, "provider_keyed")).toBeNull();
  expect(createMissionChildEffectContract({
    taskId: "task-1", agentId: "order-agent", attempt: 0, effectName: "create-order",
  }, "provider_keyed")).toBeNull();
});


test("effect payload digest is canonical across object key order", async () => {
  const first = await hashMissionChildEffectPayload({
    order: { amount: 120, currency: "EGP" },
    merchantId: "merchant-1",
  });
  const reordered = await hashMissionChildEffectPayload({
    merchantId: "merchant-1",
    order: { currency: "EGP", amount: 120 },
  });
  expect(first).toMatch(/^[a-f0-9]{64}$/);
  expect(reordered).toBe(first);
});

test("effect payload digest changes when the payload changes and rejects non-JSON data", async () => {
  const first = await hashMissionChildEffectPayload({ amount: 120 });
  const changed = await hashMissionChildEffectPayload({ amount: 121 });
  expect(first).not.toBe(changed);
  expect(await hashMissionChildEffectPayload({ amount: undefined })).toBeNull();
});
