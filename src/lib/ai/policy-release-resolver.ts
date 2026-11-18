import { z } from "zod";
import { snapshotPlainData } from "./plain-data-snapshot";

const capabilityIdSchema = z.string().min(1).max(128)
  .regex(/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/)
  .refine((value) => value.trim() === value);
const resourceTypeSchema = z.string().min(1).max(128)
  .regex(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/)
  .refine((value) => value.trim() === value);
const policyReleaseIdSchema = z.string().min(1).max(128).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).refine((value) => value.trim() === value);
const roleSchema = z.enum(["customer", "merchant", "supplier"]);
const capabilitySchema = z.object({
  id: capabilityIdSchema,
  version: z.literal(1),
  domain: z.enum(["catalog", "merchants", "orders", "inventory", "supplier", "platform"]),
  mode: z.enum(["read", "prepare"]),
  risk: z.enum(["low", "material", "critical"]),
  scope: z.enum(["public", "same_tenant"]),
  resourceTypes: z.array(resourceTypeSchema).min(1).max(32),
  allowedRoles: z.array(roleSchema).min(1).max(3),
  executionEnabled: z.literal(false),
}).strict();

export const policyManifestV1Schema = z.object({
  schemaVersion: z.literal(1),
  policyReleaseId: policyReleaseIdSchema,
  capabilities: z.array(capabilitySchema).min(1).max(256),
}).strict().superRefine((manifest, context) => {
  const ids = manifest.capabilities.map((entry) => entry.id);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({
      code: "custom",
      path: ["capabilities"],
      message: "Policy manifest capability IDs must be unique",
    });
  }
  manifest.capabilities.forEach((entry, index) => {
    for (const [field, values] of [
      ["resourceTypes", entry.resourceTypes],
      ["allowedRoles", entry.allowedRoles],
    ] as const) {
      if (new Set(values).size !== values.length) {
        context.addIssue({
          code: "custom",
          path: ["capabilities", index, field],
          message: `Policy capability ${field} must not contain duplicates`,
        });
      }
    }
  });
});

export type PolicyManifestV1 = z.infer<typeof policyManifestV1Schema>;
export type PolicyCapabilityV1 = z.infer<typeof capabilitySchema>;

export interface PolicyReleaseIdentity {
  policyReleaseId: string;
  policyManifestDigest: string;
}

export interface PolicyReleaseRecord {
  policyReleaseId: string;
  manifestDigest: string;
  manifestJson: string;
}

const policyReleaseIdentitySchema = z.object({
  policyReleaseId: policyReleaseIdSchema,
  policyManifestDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
}).strict();

const policyReleaseRecordSchema = z.object({
  policyReleaseId: policyReleaseIdSchema,
  manifestDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  manifestJson: z.string().min(1).max(1_048_576),
}).strict();

export interface PolicyReleaseRepository {
  getReleaseById(policyReleaseId: string): Promise<PolicyReleaseRecord | null>;
}

export type PolicyReleaseResolution =
  | {
      ok: true;
      release: Readonly<{
        identity: Readonly<PolicyReleaseIdentity>;
        manifest: Readonly<PolicyManifestV1>;
        canonicalManifestJson: string;
      }>;
    }
  | {
      ok: false;
      reason:
        | "release_not_found"
        | "release_unavailable"
        | "manifest_invalid"
        | "identity_mismatch"
        | "digest_mismatch";
    };

export type PolicyCapabilityResolution =
  | { ok: true; capability: Readonly<PolicyCapabilityV1> }
  | { ok: false; reason: "release_unresolved" | "capability_not_found" };

const POLICY_DIGEST_DOMAIN = "SWENETR-AI-POLICY-RELEASE\nv1\n";
const DIGEST_PATTERN = /^sha256:[a-f0-9]{64}$/;
const verifiedReleaseObjects = new WeakSet<object>();

function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Build the only accepted canonical representation. Explicit projections
 * prevent object insertion order, descriptions, or extra properties from
 * entering the authorization digest.
 */
export function canonicalizePolicyManifestV1(manifest: PolicyManifestV1): string {
  const capabilities = [...manifest.capabilities]
    .sort((left, right) => compareCodeUnits(left.id, right.id))
    .map((entry) => ({
      id: entry.id,
      version: entry.version,
      domain: entry.domain,
      mode: entry.mode,
      risk: entry.risk,
      scope: entry.scope,
      resourceTypes: [...entry.resourceTypes].sort(compareCodeUnits),
      allowedRoles: [...entry.allowedRoles].sort(compareCodeUnits),
      executionEnabled: entry.executionEnabled,
    }));

  return JSON.stringify({
    schemaVersion: manifest.schemaVersion,
    policyReleaseId: manifest.policyReleaseId,
    capabilities,
  });
}

async function digestCanonicalManifest(canonicalJson: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(POLICY_DIGEST_DOMAIN + canonicalJson),
  );
  const hex = Array.from(new Uint8Array(bytes), (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
  return `sha256:${hex}`;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) {
      deepFreeze(child);
    }
  }
  return value;
}

/**
 * Resolve only the exact immutable identity supplied by a persisted task.
 * This function deliberately has no current-release pointer or registry
 * fallback. Repository failures and every integrity mismatch fail closed.
 */
export async function resolvePolicyRelease(
  identity: PolicyReleaseIdentity,
  repository: PolicyReleaseRepository,
): Promise<PolicyReleaseResolution> {
  // Snapshot untrusted boundary objects before reading fields: never invoke
  // caller/repository getters or trust inherited properties.
  const identitySnapshot = snapshotPlainData(identity);
  const parsedIdentity = policyReleaseIdentitySchema.safeParse(identitySnapshot);
  if (!parsedIdentity.success) {
    return { ok: false, reason: "identity_mismatch" };
  }
  const requested = parsedIdentity.data;

  let rawRecord: PolicyReleaseRecord | null;
  try {
    rawRecord = await repository.getReleaseById(requested.policyReleaseId);
  } catch {
    return { ok: false, reason: "release_unavailable" };
  }
  if (rawRecord === null) return { ok: false, reason: "release_not_found" };

  const recordSnapshot = snapshotPlainData(rawRecord);
  const parsedRecord = policyReleaseRecordSchema.safeParse(recordSnapshot);
  if (!parsedRecord.success) return { ok: false, reason: "manifest_invalid" };
  const record = parsedRecord.data;

  if (record.policyReleaseId !== requested.policyReleaseId) {
    return { ok: false, reason: "identity_mismatch" };
  }
  if (record.manifestDigest !== requested.policyManifestDigest) {
    return { ok: false, reason: "digest_mismatch" };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(record.manifestJson);
  } catch {
    return { ok: false, reason: "manifest_invalid" };
  }
  const parsed = policyManifestV1Schema.safeParse(parsedJson);
  if (!parsed.success || parsed.data.policyReleaseId !== requested.policyReleaseId) {
    return { ok: false, reason: "manifest_invalid" };
  }

  const canonicalManifestJson = canonicalizePolicyManifestV1(parsed.data);
  // Requiring exact canonical bytes also rejects duplicate JSON keys,
  // non-canonical encodings, and alternate representations.
  if (record.manifestJson !== canonicalManifestJson) {
    return { ok: false, reason: "manifest_invalid" };
  }

  let recomputedDigest: string;
  try {
    recomputedDigest = await digestCanonicalManifest(canonicalManifestJson);
  } catch {
    return { ok: false, reason: "release_unavailable" };
  }
  if (recomputedDigest !== requested.policyManifestDigest) {
    return { ok: false, reason: "digest_mismatch" };
  }

  const manifest = deepFreeze(parsed.data);
  const release = deepFreeze({
    identity: {
      policyReleaseId: requested.policyReleaseId,
      policyManifestDigest: recomputedDigest,
    },
    manifest,
    canonicalManifestJson,
  });
  verifiedReleaseObjects.add(release);
  return Object.freeze({ ok: true as const, release });
}

export function resolvePolicyCapability(
  resolution: PolicyReleaseResolution,
  capabilityId: string,
): PolicyCapabilityResolution {
  if (!resolution.ok || !verifiedReleaseObjects.has(resolution.release)) {
    return { ok: false, reason: "release_unresolved" };
  }
  const capability = resolution.release.manifest.capabilities.find(
    (entry) => entry.id === capabilityId,
  );
  if (!capability) return { ok: false, reason: "capability_not_found" };
  return { ok: true, capability };
}
