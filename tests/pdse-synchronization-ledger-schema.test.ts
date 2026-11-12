import { createHash } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { verifyPdseSynchronizationLedger } from "../scripts/pdse-synchronization-ledger.mjs";

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function makeLedger(eventOverrides: Record<string, unknown> = {}, payloadOverrides: Record<string, unknown> = {}) {
  const payload = {
    sequence: 1,
    event_id: "evt-1",
    event_type: "output_submitted",
    package_id: "PKG-1",
    occurred_at: "2026-11-12T17:00:00.000Z",
    source_impact_fingerprint: "a".repeat(64),
    evidence_ref: "commit:abc123",
    ...payloadOverrides,
  };
  const entry = {
    sequence: 1,
    event_id: "evt-1",
    event_type: "output_submitted",
    package_id: "PKG-1",
    occurred_at: "2026-11-12T17:00:00.000Z",
    source_impact_fingerprint: "a".repeat(64),
    previous_hash: "0".repeat(64),
    payload,
    ...eventOverrides,
  };
  const event_hash = createHash("sha256").update(canonicalJson(entry)).digest("hex");
  return {
    engine: "SWENETR-PDSE",
    ledger: "human-acceptance-synchronization",
    mode: "read-only-dry-run",
    event_count: 1,
    chain_head: event_hash,
    packages: [],
    events: [{ ...entry, event_hash }],
    execution_authorized: false,
    implementation_authorized: false,
    dispatch_allowed: false,
    write_operations: false,
  };
}

describe("PDSE synchronization ledger closed event schema", () => {
  test("rejects an unsupported top-level event field even when the hash chain is recomputed", () => {
    const ledger = makeLedger({ reviewer_override: "untrusted" });
    expect(verifyPdseSynchronizationLedger(ledger)).toContain(
      "event 1 contains unsupported ledger fields",
    );
  });

  test("rejects an event payload field that is not allowed for its event type", () => {
    const ledger = makeLedger({}, { reviewer_override: "untrusted" });
    expect(verifyPdseSynchronizationLedger(ledger)).toContain(
      "event 1 payload contains unsupported or event-incompatible fields",
    );
  });
  test("rejects unsupported top-level ledger fields", () => {
    const ledger = { ...makeLedger(), unexpected_metadata: "untrusted" };
    expect(verifyPdseSynchronizationLedger(ledger)).toContain(
      "ledger contains unsupported top-level fields",
    );
  });

  test("rejects unsupported package snapshot fields", () => {
    const ledger = {
      ...makeLedger(),
      packages: [{ package_id: "PKG-1", unexpected_metadata: "untrusted" }],
    };
    expect(verifyPdseSynchronizationLedger(ledger)).toContain(
      "package snapshot 1 contains unsupported fields",
    );
  });
});
