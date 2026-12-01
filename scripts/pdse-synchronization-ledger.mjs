import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { verifyPdsePlanArtifact } from "./verify-pdse-plan-artifact.mjs";

const EVENT_TYPES = new Set(["output_submitted", "human_accepted", "human_rejected"]);
const EVENT_INPUT_FIELDS = {
  output_submitted: new Set([
    "sequence", "event_id", "event_type", "package_id", "occurred_at",
    "source_impact_fingerprint", "evidence_ref",
  ]),
  human_accepted: new Set([
    "sequence", "event_id", "event_type", "package_id", "occurred_at",
    "source_impact_fingerprint", "submission_event_id", "reviewer",
  ]),
  human_rejected: new Set([
    "sequence", "event_id", "event_type", "package_id", "occurred_at",
    "source_impact_fingerprint", "submission_event_id", "reviewer",
  ]),
};
const LEDGER_EVENT_FIELDS = new Set([
  "sequence", "event_id", "event_type", "package_id", "occurred_at",
  "source_impact_fingerprint", "previous_hash", "payload", "event_hash",
]);
const LEDGER_FIELDS = new Set([
  "engine", "ledger", "mode", "change_id", "source_impact_fingerprint",
  "event_count", "chain_head", "events", "packages", "execution_authorized",
  "implementation_authorized", "dispatch_allowed", "write_operations", "note",
]);
const PACKAGE_SNAPSHOT_FIELDS = new Set([
  "package_id", "state", "submitted_event_id", "decision_event_id",
  "evidence_ref", "reviewer", "unresolved_dependencies", "synchronization_status",
  "implementation_authorized", "dispatch_allowed",
]);

function hasOnlyKeys(value, allowed) {
  return Object.keys(value).every((key) => allowed.has(key));
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalJson(value[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function verifyPdseSynchronizationLedger(ledger, plan = null) {
  const errors = [];
  if (!ledger || typeof ledger !== "object" || Array.isArray(ledger)) {
    return ["ledger must be an object"];
  }
  if (!hasOnlyKeys(ledger, LEDGER_FIELDS)) errors.push("ledger contains unsupported top-level fields");
  if (ledger.engine !== "SWENETR-PDSE") errors.push("ledger engine is not SWENETR-PDSE");
  if (ledger.ledger !== "human-acceptance-synchronization") errors.push("ledger type is invalid");
  if (ledger.mode !== "read-only-dry-run") errors.push("ledger mode must be read-only-dry-run");
  if (!Array.isArray(ledger.events)) return [...errors, "ledger events must be an array"];
  const packageIds = new Set();
  if (!Array.isArray(ledger.packages)) errors.push("ledger packages must be an array");
  else {
    for (const [index, item] of ledger.packages.entries()) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        errors.push(`package snapshot ${index + 1} must be an object`);
        continue;
      }
      if (!hasOnlyKeys(item, PACKAGE_SNAPSHOT_FIELDS)) {
        errors.push(`package snapshot ${index + 1} contains unsupported fields`);
      }
      if (typeof item.package_id !== "string" || !item.package_id.trim() || packageIds.has(item.package_id)) {
        errors.push(`package snapshot ${index + 1} has a missing or duplicate package identity`);
      } else {
        packageIds.add(item.package_id);
      }
      if (!["awaiting_output", "awaiting_human_decision", "accepted", "rejected"].includes(item.state)) {
        errors.push(`package snapshot ${index + 1} has an unsupported lifecycle state`);
      }
      for (const field of ["submitted_event_id", "decision_event_id", "reviewer"]) {
        if (item[field] !== null && (typeof item[field] !== "string" || !item[field].trim())) {
          errors.push(`package snapshot ${index + 1} has an invalid ${field}`);
        }
      }
      if (item.evidence_ref !== null && (!item.evidence_ref || typeof item.evidence_ref !== "object" || Array.isArray(item.evidence_ref))) {
        errors.push(`package snapshot ${index + 1} has an invalid evidence reference map`);
      }
      if (!Array.isArray(item.unresolved_dependencies) ||
          item.unresolved_dependencies.some((dependency) => typeof dependency !== "string" || !dependency.trim()) ||
          new Set(item.unresolved_dependencies).size !== item.unresolved_dependencies.length) {
        errors.push(`package snapshot ${index + 1} has invalid unresolved dependencies`);
      }
      if (!["blocked_by_plan_gate", "accepted", "rejected_requires_revision", "waiting_for_dependencies", "awaiting_output", "awaiting_human_decision"].includes(item.synchronization_status)) {
        errors.push(`package snapshot ${index + 1} has an unsupported synchronization status`);
      }
      if (item.implementation_authorized !== false || item.dispatch_allowed !== false) {
        errors.push(`package snapshot ${index + 1} must preserve non-execution guards`);
      }
    }
  }
  let previousHash = "0".repeat(64);
  for (const [index, event] of ledger.events.entries()) {
    if (!event || typeof event !== "object" || Array.isArray(event)) {
      errors.push(`event ${index + 1} must be an object`);
      continue;
    }
    if (!hasOnlyKeys(event, LEDGER_EVENT_FIELDS)) {
      errors.push(`event ${index + 1} contains unsupported ledger fields`);
    }
    if (event.sequence !== index + 1) errors.push(`event ${index + 1} has an invalid sequence`);
    if (typeof event.package_id !== "string" || !packageIds.has(event.package_id)) errors.push(`event ${index + 1} references an unknown package snapshot`);
    if (event.previous_hash !== previousHash) errors.push(`event ${index + 1} has a broken previous-hash link`);
    const entry = { ...event };
    delete entry.event_hash;
    if (!event.payload || typeof event.payload !== "object" || Array.isArray(event.payload)) {
      errors.push(`event ${index + 1} payload must be an object`);
    } else {
      const payloadFields = EVENT_INPUT_FIELDS[event.event_type];
      if (!payloadFields || !hasOnlyKeys(event.payload, payloadFields)) {
        errors.push(`event ${index + 1} payload contains unsupported or event-incompatible fields`);
      }
      for (const field of ["sequence", "event_id", "event_type", "package_id", "occurred_at", "source_impact_fingerprint"]) {
        if (event[field] !== event.payload[field]) {
          errors.push(`event ${index + 1} ${field} does not match its payload`);
        }
      }
    }
    const expectedHash = sha256(canonicalJson(entry));
    if (event.event_hash !== expectedHash) errors.push(`event ${index + 1} hash does not match its payload`);
    previousHash = event.event_hash;
  }
  if (ledger.event_count !== ledger.events.length) errors.push("ledger event count does not match");
  if (ledger.chain_head !== previousHash) errors.push("ledger chain head does not match the final event");
  if (ledger.execution_authorized !== false || ledger.implementation_authorized !== false ||
      ledger.dispatch_allowed !== false || ledger.write_operations !== false) {
    errors.push("ledger must preserve all non-execution guards");
  }
  if (plan) {
    const planErrors = verifyPdsePlanArtifact(plan);
    if (planErrors.length) {
      errors.push("source plan is invalid");
      return errors;
    }
    if (ledger.change_id !== plan.change_id) errors.push("ledger change id does not match source plan");
    if (ledger.source_impact_fingerprint !== plan.evidence_hashes?.impact_fingerprint) {
      errors.push("ledger fingerprint does not match source plan");
    }
    const expectedIds = plan.generated_work_package_batches.flatMap((batch) =>
      batch.work_packages.map((item) => item.package_id)
    ).sort();
    const actualIds = Array.isArray(ledger.packages)
      ? ledger.packages.map((item) => item.package_id).sort()
      : [];
    if (JSON.stringify(actualIds) !== JSON.stringify(expectedIds)) {
      errors.push("ledger package identities do not match source plan");
    }
    for (const item of ledger.packages ?? []) {
      if (item.implementation_authorized !== false || item.dispatch_allowed !== false) {
        errors.push(`package ${item.package_id} must preserve non-execution guards`);
      }
      if (!Array.isArray(item.unresolved_dependencies)) {
        errors.push(`package ${item.package_id} has no dependency synchronization state`);
      }
    }
    try {
      const replayed = buildPdseSynchronizationLedger(plan, ledger.events.map((event) => event.payload));
      if (canonicalJson(replayed.packages) !== canonicalJson(ledger.packages)) {
        errors.push("ledger package snapshot does not match replayed acceptance events");
      }
    } catch (error) {
      errors.push(`ledger events cannot be replayed against source plan: ${error.message}`);
    }
  }
  return errors;
}

export function buildPdseSynchronizationLedger(plan, events = []) {
  const planErrors = verifyPdsePlanArtifact(plan);
  if (planErrors.length) {
    throw new TypeError(`Cannot synchronize an invalid plan: ${planErrors.join("; ")}`);
  }
  if (!Array.isArray(events)) throw new TypeError("synchronization events must be an array");

  const packages = plan.generated_work_package_batches.flatMap((batch) => batch.work_packages);
  const packageById = new Map(packages.map((item) => [item.package_id, item]));
  const packageStates = new Map(packages.map((item) => [item.package_id, {
    package_id: item.package_id,
    state: "awaiting_output",
    submitted_event_id: null,
    decision_event_id: null,
    evidence_ref: null,
    reviewer: null,
  }]));
  const eventIds = new Set();
  const chain = [];
  let previousHash = "0".repeat(64);

  for (const [index, event] of events.entries()) {
    if (!event || typeof event !== "object" || Array.isArray(event)) {
      throw new TypeError(`event ${index + 1} must be an object`);
    }
    if (event.sequence !== index + 1) throw new TypeError(`event ${index + 1} has an invalid sequence`);
    if (typeof event.event_id !== "string" || !event.event_id.trim() || eventIds.has(event.event_id)) {
      throw new TypeError(`event ${index + 1} has a missing or duplicate event_id`);
    }
    eventIds.add(event.event_id);
    const eventSnapshot = {
      ...event,
      ...(event.event_type === "output_submitted" &&
          event.evidence_ref && typeof event.evidence_ref === "object" &&
          !Array.isArray(event.evidence_ref)
        ? { evidence_ref: { ...event.evidence_ref } }
        : {}),
    };
    if (!EVENT_TYPES.has(event.event_type)) throw new TypeError(`event ${event.event_id} has an unsupported event_type`);
    if (!hasOnlyKeys(event, EVENT_INPUT_FIELDS[event.event_type])) {
      throw new TypeError(`event ${event.event_id} contains unsupported or event-incompatible fields`);
    }
    if (!packageById.has(event.package_id)) throw new TypeError(`event ${event.event_id} references an unknown package`);
    if (event.source_impact_fingerprint !== plan.evidence_hashes.impact_fingerprint) {
      throw new TypeError(`event ${event.event_id} references a stale impact fingerprint`);
    }
    if (typeof event.occurred_at !== "string" || Number.isNaN(Date.parse(event.occurred_at))) {
      throw new TypeError(`event ${event.event_id} requires a valid occurred_at timestamp`);
    }
    const state = packageStates.get(event.package_id);
    if (event.event_type === "output_submitted") {
      if (!["awaiting_output", "rejected"].includes(state.state)) {
        throw new TypeError(`package ${event.package_id} cannot submit output from state ${state.state}`);
      }
      const requiredOutputs = packageById.get(event.package_id).required_outputs;
      if (!Array.isArray(requiredOutputs) || requiredOutputs.length === 0 ||
          requiredOutputs.some((output) => typeof output !== "string" || !output.trim())) {
        throw new TypeError(`package ${event.package_id} has no valid required outputs to evidence`);
      }
      if (!event.evidence_ref || typeof event.evidence_ref !== "object" || Array.isArray(event.evidence_ref)) {
        throw new TypeError(`event ${event.event_id} requires an output-to-evidence reference map`);
      }
      const evidenceOutputs = Object.keys(event.evidence_ref).sort();
      const expectedOutputs = [...requiredOutputs].sort();
      if (JSON.stringify(evidenceOutputs) !== JSON.stringify(expectedOutputs)) {
        throw new TypeError(`event ${event.event_id} evidence must cover every required output exactly once`);
      }
      for (const output of requiredOutputs) {
        const reference = event.evidence_ref[output];
        if (typeof reference !== "string" || !reference.trim()) {
          throw new TypeError(`event ${event.event_id} requires a non-empty evidence reference for output: ${output}`);
        }
      }
      state.state = "awaiting_human_decision";
      state.submitted_event_id = event.event_id;
      state.decision_event_id = null;
      state.reviewer = null;
      state.evidence_ref = eventSnapshot.evidence_ref;
    } else {
      if (state.state !== "awaiting_human_decision") {
        throw new TypeError(`package ${event.package_id} has no submitted output awaiting a decision`);
      }
      if (event.submission_event_id !== state.submitted_event_id) {
        throw new TypeError(`event ${event.event_id} does not reference the current output submission`);
      }
      if (typeof event.reviewer !== "string" || !event.reviewer.trim()) {
        throw new TypeError(`event ${event.event_id} requires a reviewer`);
      }
      if (event.event_type === "human_accepted") {
        if (packageById.get(event.package_id).execution_status !== "planning_only") {
          throw new TypeError(`package ${event.package_id} cannot be accepted while its plan execution gate is blocked`);
        }
        const unresolved = packageById.get(event.package_id).depends_on.filter((dependencyId) =>
          packageStates.get(dependencyId)?.state !== "accepted"
        );
        if (unresolved.length) {
          throw new TypeError(`package ${event.package_id} cannot be accepted before dependencies: ${unresolved.join(", ")}`);
        }
        state.state = "accepted";
      } else {
        state.state = "rejected";
      }
      state.decision_event_id = event.event_id;
      state.reviewer = event.reviewer;
    }
    const entry = {
      sequence: event.sequence,
      event_id: event.event_id,
      event_type: event.event_type,
      package_id: event.package_id,
      occurred_at: event.occurred_at,
      source_impact_fingerprint: event.source_impact_fingerprint,
      previous_hash: previousHash,
      payload: eventSnapshot,
    };
    const eventHash = sha256(canonicalJson(entry));
    chain.push({ ...entry, event_hash: eventHash });
    previousHash = eventHash;
  }

  const snapshots = packages.map((item) => {
    const state = packageStates.get(item.package_id);
    const unresolvedDependencies = item.depends_on.filter((dependencyId) =>
      packageStates.get(dependencyId)?.state !== "accepted"
    );
    const planGateOpen = item.execution_status === "planning_only";
    return {
      ...state,
      unresolved_dependencies: unresolvedDependencies,
      synchronization_status: !planGateOpen
        ? "blocked_by_plan_gate"
        : state.state === "accepted"
          ? "accepted"
          : state.state === "rejected"
            ? "rejected_requires_revision"
            : unresolvedDependencies.length
              ? "waiting_for_dependencies"
              : state.state,
      implementation_authorized: false,
      dispatch_allowed: false,
    };
  });
  return {
    engine: "SWENETR-PDSE",
    ledger: "human-acceptance-synchronization",
    mode: "read-only-dry-run",
    change_id: plan.change_id,
    source_impact_fingerprint: plan.evidence_hashes.impact_fingerprint,
    event_count: chain.length,
    chain_head: previousHash,
    events: chain,
    packages: snapshots,
    execution_authorized: false,
    implementation_authorized: false,
    dispatch_allowed: false,
    write_operations: false,
    note: "Acceptance events are review evidence only. Each required output must have a non-empty evidence reference, but references are not dereferenced or externally verified. This ledger cannot authorize implementation, dispatch, merge, deployment, or production writes.",
  };
}

function main() {
  const planPath = process.argv[2];
  const eventsPath = process.argv[3];
  if (!planPath) {
    process.stderr.write("Usage: node scripts/pdse-synchronization-ledger.mjs <plan.json> [events.json]\n");
    process.exitCode = 2;
    return;
  }
  try {
    const plan = JSON.parse(readFileSync(planPath, "utf8"));
    const events = eventsPath ? JSON.parse(readFileSync(eventsPath, "utf8")) : [];
    const ledger = buildPdseSynchronizationLedger(plan, events);
    process.stdout.write(`${JSON.stringify(ledger, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`Unable to build PDSE synchronization ledger: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith("pdse-synchronization-ledger.mjs")) main();
