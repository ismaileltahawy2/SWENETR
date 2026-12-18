import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { requestAgentMissionCancellation } from "../src/lib/agents/request-agent-mission-cancellation.server";
import { decideAgentMissionCancellation } from "../src/lib/agents/decide-agent-mission-cancellation.server";
import { readAgentMissionCancellationQuiescence } from "../src/lib/agents/read-agent-mission-cancellation-quiescence.server";
import { persistAgentMissionCancellationQuiescence } from "../src/lib/agents/persist-agent-mission-cancellation-quiescence.server";
import { finalizeAgentMissionCancellation } from "../src/lib/agents/finalize-agent-mission-cancellation.server";

const unavailableDatabase = {
  prepare() { throw new Error("simulated D1 prepare failure"); },
  async batch() { throw new Error("simulated D1 batch failure"); },
} as unknown as D1Database;

const batchUnavailableStatement = {
  bind() { return batchUnavailableStatement; },
  async first<T>() { return null as T; },
};
const batchUnavailableDatabase = {
  prepare() { return batchUnavailableStatement; },
  async batch() { throw new Error("simulated D1 batch failure"); },
} as unknown as D1Database;

describe("mission cancellation services fail closed on infrastructure errors", () => {
  test("request service converts an initial D1 read failure to conflict", async () => {
    await expect(requestAgentMissionCancellation(
      unavailableDatabase,
      { authenticated: true, principalType: "user", principalId: "user:test", tenantId: "tenant:test" },
      { missionId: "mission:test", reasonCode: "operator_request", idempotencyKey: "request-key-0001" },
    )).resolves.toEqual({ status: "conflict" });
  });

  test("decision service converts an initial D1 read failure to conflict", async () => {
    await expect(decideAgentMissionCancellation(
      unavailableDatabase,
      { authenticated: true, userId: "user:reviewer", tenantId: "tenant:test" },
      {
        requestId: "request:test",
        requestSha256: "a".repeat(64),
        decision: "approved",
        reasonCode: "review_approved",
        idempotencyKey: "decision-key-0001",
      },
    )).resolves.toEqual({ status: "conflict" });
  });

  test("quiescence reader converts a D1 snapshot failure to conflict", async () => {
    await expect(readAgentMissionCancellationQuiescence(
      unavailableDatabase,
      { authenticated: true, tenantId: "tenant:test", canReadCancellationQuiescence: true },
      { missionId: "mission:test", decisionId: "decision:test" },
    )).resolves.toEqual({ status: "conflict" });
  });

  test("quiescence persistence converts an initial D1 read failure to conflict", async () => {
    await expect(persistAgentMissionCancellationQuiescence(
      unavailableDatabase,
      { authenticated: true, tenantId: "tenant:test", canPersistCancellationQuiescence: true },
      { missionId: "mission:test", decisionId: "decision:test", idempotencyKey: "persist-key-0001" },
    )).resolves.toEqual({ status: "conflict" });
  });

  test("finalization converts an initial D1 read failure to conflict", async () => {
    await expect(finalizeAgentMissionCancellation(
      unavailableDatabase,
      { authenticated: true, tenantId: "tenant:test", canFinalizeMissionCancellation: true },
      {
        caseId: "case:test",
        evidenceVersion: 1,
        snapshotSha256: "b".repeat(64),
        idempotencyKey: "finalize-key-0001",
      },
    )).resolves.toEqual({ status: "conflict" });
  });

  test("request service converts a failed multi-read D1 batch to conflict", async () => {
    await expect(requestAgentMissionCancellation(
      batchUnavailableDatabase,
      { authenticated: true, principalType: "user", principalId: "user:test", tenantId: "tenant:test" },
      { missionId: "mission:test", reasonCode: "operator_request", idempotencyKey: "request-key-0002" },
    )).resolves.toEqual({ status: "conflict" });
  });

  test("decision service converts a failed evidence D1 batch to conflict", async () => {
    await expect(decideAgentMissionCancellation(
      batchUnavailableDatabase,
      { authenticated: true, userId: "user:reviewer", tenantId: "tenant:test" },
      {
        requestId: "request:test",
        requestSha256: "c".repeat(64),
        decision: "approved",
        reasonCode: "review_approved",
        idempotencyKey: "decision-key-0002",
      },
    )).resolves.toEqual({ status: "conflict" });
  });

  test("quiescence reader converts a failed D1 batch to conflict", async () => {
    await expect(readAgentMissionCancellationQuiescence(
      batchUnavailableDatabase,
      { authenticated: true, tenantId: "tenant:test", canReadCancellationQuiescence: true },
      { missionId: "mission:test", decisionId: "decision:test" },
    )).resolves.toEqual({ status: "conflict" });
  });

});
