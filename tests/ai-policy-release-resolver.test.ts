import { describe, expect, test } from "bun:test";
import candidatePolicy from "../docs/ai-policy/commerce-ai-v1.candidate.json";
import { AGENT_CAPABILITIES } from "../src/lib/ai/capability-registry";
import {
  canonicalizePolicyManifestV1,
  policyManifestV1Schema,
  resolvePolicyCapability,
  resolvePolicyRelease,
  type PolicyReleaseRecord,
} from "../src/lib/ai/policy-release-resolver";

const manifest = {
  schemaVersion: 1 as const,
  policyReleaseId: "fixture-policy-v1",
  capabilities: [
    {
      id: "orders.customer.read-own",
      version: 1 as const,
      domain: "orders" as const,
      mode: "read" as const,
      risk: "low" as const,
      scope: "same_tenant" as const,
      resourceTypes: ["customer_order"],
      allowedRoles: ["customer" as const],
      executionEnabled: false as const,
    },
  ],
};

async function makeRecord(): Promise<PolicyReleaseRecord> {
  const canonical = canonicalizePolicyManifestV1(manifest);
  const input = "SWENETR-AI-POLICY-RELEASE\nv1\n" + canonical;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  const hex = Array.from(new Uint8Array(bytes), (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
  return {
    policyReleaseId: manifest.policyReleaseId,
    manifestDigest: `sha256:${hex}`,
    manifestJson: canonical,
  };
}

function repositoryFor(record: PolicyReleaseRecord | null, onRead?: () => void) {
  return {
    async getReleaseById(id: string) {
      onRead?.();
      if (record?.policyReleaseId !== id) return null;
      return record;
    },
  };
}

describe("immutable policy release resolver", () => {
  test("candidate manifest exactly snapshots every authorization field in the source registry", () => {
    const compare = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
    const sourceCapabilities = Object.values(AGENT_CAPABILITIES)
      .map((entry) => ({
        id: entry.id,
        version: entry.version,
        domain: entry.domain,
        mode: entry.mode,
        risk: entry.risk,
        scope: entry.scope,
        resourceTypes: [...entry.resourceTypes].sort(compare),
        allowedRoles: [...entry.allowedRoles].sort(compare),
        executionEnabled: entry.executionEnabled,
      }))
      .sort((left, right) => compare(left.id, right.id));
    expect(candidatePolicy.manifest.capabilities).toEqual(sourceCapabilities);
  });

  test("recomputes the frozen commerce-ai-v1 candidate golden digest without activating it", async () => {
    const parsed = policyManifestV1Schema.parse(candidatePolicy.manifest);
    const canonical = canonicalizePolicyManifestV1(parsed);
    const input = "SWENETR-AI-POLICY-RELEASE\nv1\n" + canonical;
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
    const hex = Array.from(new Uint8Array(bytes), (value) =>
      value.toString(16).padStart(2, "0"),
    ).join("");
    expect(`sha256:${hex}`).toBe(candidatePolicy.manifestDigest);
    expect(candidatePolicy.recordStatus).toBe("candidate-not-approved-not-active");
  });

  test("accepts an exact immutable release ID and recomputed digest", async () => {
    const record = await makeRecord();
    const result = await resolvePolicyRelease({
      policyReleaseId: record.policyReleaseId,
      policyManifestDigest: record.manifestDigest,
    }, repositoryFor(record));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.release.manifest.policyReleaseId).toBe("fixture-policy-v1");
    expect(result.release.canonicalManifestJson).toBe(record.manifestJson);
  });

  test("fails closed when the exact release ID is absent", async () => {
    const result = await resolvePolicyRelease({
      policyReleaseId: "missing-policy-v1",
      policyManifestDigest: "sha256:" + "a".repeat(64),
    }, repositoryFor(null));
    expect(result).toEqual({ ok: false, reason: "release_not_found" });
  });

  test("rejects release IDs with trailing noncanonical characters before lookup", async () => {
    let reads = 0;
    const result = await resolvePolicyRelease({
      policyReleaseId: "fixture-policy-v1!",
      policyManifestDigest: "sha256:" + "a".repeat(64),
    }, repositoryFor(null, () => { reads += 1; }));
    expect(result).toEqual({ ok: false, reason: "identity_mismatch" });
    expect(reads).toBe(0);
  });

  test("rejects malformed release IDs before repository lookup", async () => {
    let reads = 0;
    const result = await resolvePolicyRelease({
      policyReleaseId: "Fixture-Policy",
      policyManifestDigest: "sha256:" + "a".repeat(64),
    }, repositoryFor(null, () => { reads += 1; }));
    expect(result).toEqual({ ok: false, reason: "identity_mismatch" });
    expect(reads).toBe(0);
  });

  test("rejects malformed task digest before repository lookup", async () => {
    let reads = 0;
    const result = await resolvePolicyRelease({
      policyReleaseId: manifest.policyReleaseId,
      policyManifestDigest: "SHA256:" + "a".repeat(64),
    }, repositoryFor(null, () => { reads += 1; }));
    expect(result).toEqual({ ok: false, reason: "identity_mismatch" });
    expect(reads).toBe(0);
  });

  test("rejects a task-pinned digest with a trailing line terminator before lookup", async () => {
    let reads = 0;
    const record = await makeRecord();
    const result = await resolvePolicyRelease({
      policyReleaseId: record.policyReleaseId,
      policyManifestDigest: record.manifestDigest + "\n",
    }, repositoryFor(record, () => { reads += 1; }));
    expect(result).toEqual({ ok: false, reason: "identity_mismatch" });
    expect(reads).toBe(0);
  });

  test("rejects a stored release digest with a trailing line terminator", async () => {
    const record = await makeRecord();
    const result = await resolvePolicyRelease({
      policyReleaseId: record.policyReleaseId,
      policyManifestDigest: record.manifestDigest,
    }, repositoryFor({ ...record, manifestDigest: record.manifestDigest + "\n" }));
    expect(result).toEqual({ ok: false, reason: "manifest_invalid" });
  });

  test("fails closed when the repository is unavailable", async () => {
    const result = await resolvePolicyRelease({
      policyReleaseId: manifest.policyReleaseId,
      policyManifestDigest: "sha256:" + "a".repeat(64),
    }, {
      async getReleaseById() { throw new Error("storage unavailable"); },
    });
    expect(result).toEqual({ ok: false, reason: "release_unavailable" });
  });

  test("rejects a repository row whose release ID does not match the requested ID", async () => {
    const record = await makeRecord();
    const result = await resolvePolicyRelease({
      policyReleaseId: "other-policy-v1",
      policyManifestDigest: record.manifestDigest,
    }, {
      async getReleaseById() {
        return record;
      },
    });
    expect(result).toEqual({ ok: false, reason: "identity_mismatch" });
  });

  test("rejects stored digest mismatch and recomputed digest mismatch", async () => {
    const record = await makeRecord();
    const storedMismatch = await resolvePolicyRelease({
      policyReleaseId: record.policyReleaseId,
      policyManifestDigest: "sha256:" + "b".repeat(64),
    }, repositoryFor(record));
    expect(storedMismatch).toEqual({ ok: false, reason: "digest_mismatch" });

    const tampered = {
      ...record,
      manifestJson: record.manifestJson.replace("orders.customer.read-own", "orders.customer.read-other"),
    };
    const recomputedMismatch = await resolvePolicyRelease({
      policyReleaseId: tampered.policyReleaseId,
      policyManifestDigest: record.manifestDigest,
    }, repositoryFor(tampered));
    expect(recomputedMismatch).toEqual({ ok: false, reason: "digest_mismatch" });
  });

  test("rejects invalid schemas, unknown fields and duplicate capability IDs", async () => {
    const record = await makeRecord();
    const unknownField = JSON.parse(record.manifestJson);
    unknownField.isOwner = true;
    expect(policyManifestV1Schema.safeParse(unknownField).success).toBe(false);

    const duplicate = JSON.parse(record.manifestJson);
    duplicate.capabilities.push({ ...duplicate.capabilities[0] });
    expect(policyManifestV1Schema.safeParse(duplicate).success).toBe(false);

    const invalidMode = JSON.parse(record.manifestJson);
    invalidMode.capabilities[0].mode = "execute";
    expect(policyManifestV1Schema.safeParse(invalidMode).success).toBe(false);

    const malformedCapabilityId = JSON.parse(record.manifestJson);
    malformedCapabilityId.capabilities[0].id = "orders.customer.read own";
    expect(policyManifestV1Schema.safeParse(malformedCapabilityId).success).toBe(false);

    const malformedResourceType = JSON.parse(record.manifestJson);
    malformedResourceType.capabilities[0].resourceTypes = ["customer-order"];
    expect(policyManifestV1Schema.safeParse(malformedResourceType).success).toBe(false);

    const executionEnabled = JSON.parse(record.manifestJson);
    executionEnabled.capabilities[0].executionEnabled = true;
    expect(policyManifestV1Schema.safeParse(executionEnabled).success).toBe(false);

    const duplicateResourceTypes = JSON.parse(record.manifestJson);
    duplicateResourceTypes.capabilities[0].resourceTypes.push("customer_order");
    expect(policyManifestV1Schema.safeParse(duplicateResourceTypes).success).toBe(false);
  });

  test("rejects duplicate JSON object keys in stored manifest bytes", async () => {
    const record = await makeRecord();
    const duplicateKeyJson = record.manifestJson.replace(
      '"schemaVersion":1,',
      '"schemaVersion":1,"schemaVersion":1,',
    );
    const result = await resolvePolicyRelease({
      policyReleaseId: record.policyReleaseId,
      policyManifestDigest: record.manifestDigest,
    }, repositoryFor({ ...record, manifestJson: duplicateKeyJson }));
    expect(result).toEqual({ ok: false, reason: "manifest_invalid" });
  });

  test("requires exact canonical bytes and rejects noncanonical JSON", async () => {
    const record = await makeRecord();
    const result = await resolvePolicyRelease({
      policyReleaseId: record.policyReleaseId,
      policyManifestDigest: record.manifestDigest,
    }, repositoryFor({ ...record, manifestJson: JSON.stringify(JSON.parse(record.manifestJson), null, 2) }));
    expect(result).toEqual({ ok: false, reason: "manifest_invalid" });
  });

  test("authorization-field changes alter canonical bytes while display-only descriptions do not", () => {
    const baseline = canonicalizePolicyManifestV1(manifest);
    expect(canonicalizePolicyManifestV1({ ...manifest, policyReleaseId: "fixture-policy-v2" })).not.toBe(baseline);
    const capability = manifest.capabilities[0];
    const variants = [
      { ...capability, id: "orders.customer.read-other" },
      { ...capability, domain: "inventory" as const },
      { ...capability, mode: "prepare" as const },
      { ...capability, risk: "material" as const },
      { ...capability, scope: "public" as const },
      { ...capability, resourceTypes: ["customer_order_archive"] },
      { ...capability, allowedRoles: ["merchant" as const] },
    ];
    for (const changed of variants) {
      expect(canonicalizePolicyManifestV1({
        ...manifest,
        capabilities: [changed],
      })).not.toBe(baseline);
    }

    const withDisplayDescription = {
      ...manifest,
      capabilities: [{
        ...capability,
        description: "Display-only wording does not alter authorization.",
      }],
    } as unknown as typeof manifest;
    expect(canonicalizePolicyManifestV1(withDisplayDescription)).toBe(baseline);
    expect(policyManifestV1Schema.safeParse({
      ...manifest,
      capabilities: [{ ...capability, executionEnabled: true }],
    }).success).toBe(false);
    expect(policyManifestV1Schema.safeParse({ ...manifest, schemaVersion: 2 }).success).toBe(false);
  });

  test("canonicalization is independent of capability and set ordering", () => {
    const reversed = {
      ...manifest,
      capabilities: [...manifest.capabilities].reverse().map((entry) => ({
        ...entry,
        resourceTypes: [...entry.resourceTypes].reverse(),
        allowedRoles: [...entry.allowedRoles].reverse(),
      })),
    };
    expect(canonicalizePolicyManifestV1(reversed)).toBe(canonicalizePolicyManifestV1(manifest));
  });

  test("returns deeply frozen release data and resolves only capabilities in that release", async () => {
    const record = await makeRecord();
    const result = await resolvePolicyRelease({
      policyReleaseId: record.policyReleaseId,
      policyManifestDigest: record.manifestDigest,
    }, repositoryFor(record));
    const found = resolvePolicyCapability(result, "orders.customer.read-own");
    const missing = resolvePolicyCapability(result, "orders.customer.execute");
    expect(found.ok).toBe(true);
    expect(missing).toEqual({ ok: false, reason: "capability_not_found" });
    if (result.ok) {
      expect(Object.isFrozen(result.release)).toBe(true);
      expect(Object.isFrozen(result.release.manifest.capabilities)).toBe(true);
      expect(Object.isFrozen(result.release.manifest.capabilities[0])).toBe(true);
    }
  });

  test("rejects caller-forged successful resolution objects", () => {
    const forged = {
      ok: true as const,
      release: {
        identity: {
          policyReleaseId: manifest.policyReleaseId,
          policyManifestDigest: "sha256:" + "a".repeat(64),
        },
        manifest,
        canonicalManifestJson: canonicalizePolicyManifestV1(manifest),
      },
    };
    expect(resolvePolicyCapability(forged, "orders.customer.read-own")).toEqual({
      ok: false,
      reason: "release_unresolved",
    });
  });

  test("rejects accessor-backed task identities without invoking getters", async () => {
    let getterCalls = 0;
    const identity = Object.defineProperties({}, {
      policyReleaseId: { enumerable: true, get() { getterCalls += 1; return manifest.policyReleaseId; } },
      policyManifestDigest: { enumerable: true, get() { getterCalls += 1; return "sha256:" + "a".repeat(64); } },
    }) as { policyReleaseId: string; policyManifestDigest: string };
    const result = await resolvePolicyRelease(identity, repositoryFor(null));
    expect(result).toEqual({ ok: false, reason: "identity_mismatch" });
    expect(getterCalls).toBe(0);
  });

  test("rejects inherited repository record properties", async () => {
    const valid = await makeRecord();
    const inherited = Object.create({
      policyReleaseId: valid.policyReleaseId,
      manifestDigest: valid.manifestDigest,
      manifestJson: valid.manifestJson,
    }) as PolicyReleaseRecord;
    const result = await resolvePolicyRelease({
      policyReleaseId: valid.policyReleaseId,
      policyManifestDigest: valid.manifestDigest,
    }, {
      async getReleaseById() { return inherited; },
    });
    expect(result).toEqual({ ok: false, reason: "manifest_invalid" });
  });

  test("rejects accessor-backed repository records without invoking getters", async () => {
    const valid = await makeRecord();
    let getterCalls = 0;
    const record = Object.defineProperties({}, {
      policyReleaseId: { enumerable: true, value: valid.policyReleaseId },
      manifestDigest: { enumerable: true, value: valid.manifestDigest },
      manifestJson: { enumerable: true, get() { getterCalls += 1; return valid.manifestJson; } },
    }) as PolicyReleaseRecord;
    const result = await resolvePolicyRelease({
      policyReleaseId: valid.policyReleaseId,
      policyManifestDigest: valid.manifestDigest,
    }, {
      async getReleaseById() { return record; },
    });
    expect(result).toEqual({ ok: false, reason: "manifest_invalid" });
    expect(getterCalls).toBe(0);
  });

  test("does not resolve a capability from any registry when release resolution failed", () => {
    const result = resolvePolicyCapability(
      { ok: false, reason: "release_not_found" },
      "orders.customer.read-own",
    );
    expect(result).toEqual({ ok: false, reason: "release_unresolved" });
  });
});
