import { describe, expect, test } from "bun:test";
import { aggregateAgentCapabilityMetrics, summarizeAiControlPlaneTasks } from "../src/lib/ai/control-plane-metrics";

const envelope = (intent: string) => JSON.stringify({
  schemaVersion: 1,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human", id: "actor-1" },
  tenantId: "tenant-1",
  intent,
  mode: "read",
  resourceScope: [{ type: "public_catalog_product", id: "product-1", tenantId: "tenant-1" }],
  capabilityIds: [intent],
  policyVersion: "v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-14T10:00:00.000Z",
  expiresAt: "2026-11-14T10:05:00.000Z",
});

describe("AI control-plane task metrics", () => {
  test("computes success rate from terminal outcomes, excluding in-flight tasks", () => {
    const result = summarizeAiControlPlaneTasks([
      { envelope_json: envelope("catalog.public.read"), state: "succeeded" },
      { envelope_json: envelope("catalog.public.read"), state: "failed" },
      { envelope_json: envelope("catalog.public.read"), state: "queued" },
      { envelope_json: envelope("catalog.public.read"), state: "timed_out" },
    ]);
    expect(result.byCapability["catalog.public.read"]).toEqual({
      total: 4,
      states: { succeeded: 1, failed: 1, queued: 1, timed_out: 1 },
      terminalCount: 3,
      inFlightCount: 1,
      successRatePercent: 33.33,
    });
    expect(result).toMatchObject({
      sampledTaskCount: 4,
      validTaskCount: 4,
      malformedEnvelopeCount: 0,
      unknownStateCount: 0,
    });
  });

  test("excludes malformed envelopes and unknown lifecycle states from capability metrics", () => {
    const result = summarizeAiControlPlaneTasks([
      { envelope_json: "{broken", state: "succeeded" },
      { envelope_json: envelope("catalog.public.read"), state: "unknown_state" },
      { envelope_json: envelope("catalog.public.read"), state: "policy_checked" },
    ]);
    expect(result).toMatchObject({
      sampledTaskCount: 3,
      validTaskCount: 1,
      malformedEnvelopeCount: 1,
      unknownStateCount: 1,
    });
    expect(result.byCapability["catalog.public.read"]).toEqual({
      total: 1,
      states: { policy_checked: 1 },
      terminalCount: 0,
      inFlightCount: 1,
      successRatePercent: null,
    });
  });

  test("aggregates capability metrics into each registered specialist without double-counting", () => {
    const result = summarizeAiControlPlaneTasks([
      { envelope_json: envelope("catalog.public.read"), state: "succeeded" },
      { envelope_json: envelope("catalog.public.read"), state: "rejected" },
    ]);
    expect(result.byAgent["catalog-guide"]).toEqual({
      total: 2,
      states: { succeeded: 1, rejected: 1 },
      terminalCount: 2,
      inFlightCount: 0,
      successRatePercent: 50,
    });
    expect(result.byAgent["buyer-support"]?.total).toBe(0);
    expect(result.byAgent["buyer-support"]?.successRatePercent).toBeNull();
  });

  test("deduplicates repeated capability IDs when aggregating agent metrics", () => {
    const capabilityMetrics = {
      "catalog.public.read": {
        total: 3,
        states: { succeeded: 2, failed: 1 },
        terminalCount: 3,
        inFlightCount: 0,
        successRatePercent: 66.67,
      },
    };
    expect(aggregateAgentCapabilityMetrics(
      ["catalog.public.read", "catalog.public.read"],
      capabilityMetrics,
    )).toEqual({
      total: 3,
      states: { succeeded: 2, failed: 1 },
      terminalCount: 3,
      inFlightCount: 0,
      successRatePercent: 66.67,
    });
  });

  test("returns no success rate when no terminal task has completed", () => {
    const result = summarizeAiControlPlaneTasks([
      { envelope_json: envelope("catalog.public.read"), state: "dispatched" },
    ]);
    expect(result.byCapability["catalog.public.read"]?.successRatePercent).toBeNull();
  });
});
