import { aiTaskEnvelopeSchema, AI_TASK_STATES, isTerminalAiTaskState, type AiTaskEnvelope, type AiTaskState } from "./task-contract";
import { listRegisteredAgents } from "./agent-registry";

export interface AiControlPlaneTaskRow {
  envelope_json: string;
  state: string;
}

export interface AiCapabilityTaskMetrics {
  total: number;
  states: Record<string, number>;
  terminalCount: number;
  inFlightCount: number;
  successRatePercent: number | null;
}

export interface AiControlPlaneMetrics {
  byCapability: Record<string, AiCapabilityTaskMetrics>;
  byAgent: Record<string, AiCapabilityTaskMetrics>;
  sampledTaskCount: number;
  validTaskCount: number;
  malformedEnvelopeCount: number;
  unknownStateCount: number;
}

/**
 * Builds bounded, aggregate-only control-plane metrics from persisted task
 * rows. Invalid historical records are counted as data-quality issues and
 * never interpreted as capability or lifecycle evidence.
 */
export function summarizeAiControlPlaneTasks(
  rows: readonly AiControlPlaneTaskRow[],
): AiControlPlaneMetrics {
  const byCapability = Object.create(null) as Record<string, AiCapabilityTaskMetrics>;
  let validTaskCount = 0;
  let malformedEnvelopeCount = 0;
  let unknownStateCount = 0;

  for (const row of rows) {
    let envelope: AiTaskEnvelope;
    try {
      const parsed = aiTaskEnvelopeSchema.safeParse(JSON.parse(row.envelope_json));
      if (!parsed.success) {
        malformedEnvelopeCount += 1;
        continue;
      }
      envelope = parsed.data;
    } catch {
      malformedEnvelopeCount += 1;
      continue;
    }

    if (!(AI_TASK_STATES as readonly string[]).includes(row.state)) {
      unknownStateCount += 1;
      continue;
    }

    validTaskCount += 1;
    const current = byCapability[envelope.intent] ??= {
      total: 0,
      states: {},
      terminalCount: 0,
      inFlightCount: 0,
      successRatePercent: null,
    };
    const state = row.state as AiTaskState;
    current.total += 1;
    current.states[state] = (current.states[state] ?? 0) + 1;
    if (isTerminalAiTaskState(state)) current.terminalCount += 1;
    else current.inFlightCount += 1;
  }

  for (const metrics of Object.values(byCapability)) {
    metrics.successRatePercent = metrics.terminalCount === 0
      ? null
      : Math.round(((metrics.states.succeeded ?? 0) / metrics.terminalCount) * 10_000) / 100;
  }

  const byAgent = Object.create(null) as Record<string, AiCapabilityTaskMetrics>;
  for (const agent of listRegisteredAgents()) {
    const aggregate: AiCapabilityTaskMetrics = {
      total: 0,
      states: {},
      terminalCount: 0,
      inFlightCount: 0,
      successRatePercent: null,
    };
    for (const capabilityId of agent.capabilityIds) {
      const capabilityMetrics = byCapability[capabilityId];
      if (!capabilityMetrics) continue;
      aggregate.total += capabilityMetrics.total;
      aggregate.terminalCount += capabilityMetrics.terminalCount;
      aggregate.inFlightCount += capabilityMetrics.inFlightCount;
      for (const [state, count] of Object.entries(capabilityMetrics.states)) {
        aggregate.states[state] = (aggregate.states[state] ?? 0) + count;
      }
    }
    aggregate.successRatePercent = aggregate.terminalCount === 0
      ? null
      : Math.round(((aggregate.states.succeeded ?? 0) / aggregate.terminalCount) * 10_000) / 100;
    byAgent[agent.id] = aggregate;
  }

  return {
    byCapability,
    byAgent,
    sampledTaskCount: rows.length,
    validTaskCount,
    malformedEnvelopeCount,
    unknownStateCount,
  };
}
