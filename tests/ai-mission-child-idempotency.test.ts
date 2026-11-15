import { expect, test } from "bun:test";
import { createMissionChildIdempotencyContract } from "../src/lib/ai/mission-child-idempotency";

test("idempotency contract is stable for the same task, agent and attempt", () => {
  const first = createMissionChildIdempotencyContract({
    taskId: "task/one", agentId: "catalog-guide", attempt: 1,
  });
  const second = createMissionChildIdempotencyContract({
    taskId: "task/one", agentId: "catalog-guide", attempt: 1,
  });
  expect(first).not.toBeNull();
  expect(second?.key).toBe(first?.key);
  expect(first?.guarantee).toBe("stable_per_task_agent_attempt");
  expect(first?.retryPolicy).toBe(
    "forbidden_without_idempotent_handler_or_transactional_effect_receipt",
  );
});

test("a new attempt receives a different idempotency key", () => {
  const first = createMissionChildIdempotencyContract({
    taskId: "task-one", agentId: "catalog-guide", attempt: 1,
  });
  const second = createMissionChildIdempotencyContract({
    taskId: "task-one", agentId: "catalog-guide", attempt: 2,
  });
  expect(first?.key).not.toBe(second?.key);
});

test("invalid idempotency identities fail closed", () => {
  expect(createMissionChildIdempotencyContract({
    taskId: "", agentId: "catalog-guide", attempt: 1,
  })).toBeNull();
  expect(createMissionChildIdempotencyContract({
    taskId: "task-one", agentId: "catalog-guide", attempt: 0,
  })).toBeNull();
});
