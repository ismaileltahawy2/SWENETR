/**
 * Pure resolver for an immutable, server-loaded currency registry snapshot.
 *
 * This module is deliberately not wired to product/order writers yet. It
 * contains no runtime Intl fallback, database access, seed data or activation
 * side effect. The caller must load the exact immutable registry/event rows
 * from trusted server-side storage.
 */

export const CURRENCY_REGISTRY_PURPOSES = [
  "commerce_transaction",
  "reporting_display",
  "fx_source_display",
  "fx_target_display",
] as const;

export type CurrencyRegistryPurpose = (typeof CURRENCY_REGISTRY_PURPOSES)[number];

export type CurrencyRegistryRelease = {
  id: string;
  registryKey: string;
  sourceArtifactSha256: string;
  sourcePublicationDate: string;
};

export type CurrencyRegistryDefinition = {
  releaseId: string;
  currencyCode: string;
  numericCode: string;
  currencyName: string;
  minorDigits: number | null;
  classification:
    | "ordinary_currency"
    | "fund"
    | "precious_metal"
    | "special_purpose"
    | "non_currency"
    | "precision_not_applicable"
    | "precision_missing";
};

export type CurrencyRegistryPurposePolicy = {
  releaseId: string;
  currencyCode: string;
  purpose: CurrencyRegistryPurpose;
  eligibility: "eligible" | "excluded";
};

export type CurrencyRegistryReleaseEvent = {
  sequence: number;
  releaseId: string;
  eventType: "submitted" | "review_approved" | "review_rejected" | "suspended" | "retired";
};

export type CurrencyRegistryActivationEvent = {
  sequence: number;
  purpose: CurrencyRegistryPurpose;
  releaseId: string;
  action: "activate" | "deactivate";
  approvalEventSequence: number | null;
};

export type CurrencyRegistrySnapshot = {
  releases: readonly CurrencyRegistryRelease[];
  definitions: readonly CurrencyRegistryDefinition[];
  purposePolicies: readonly CurrencyRegistryPurposePolicy[];
  releaseEvents: readonly CurrencyRegistryReleaseEvent[];
  activationEvents: readonly CurrencyRegistryActivationEvent[];
};

export type ResolvedCurrencyDefinition = {
  state: "verified";
  currency: string;
  numericCode: string;
  currencyName: string;
  minorDigits: number;
  definitionReleaseId: string;
  purpose: CurrencyRegistryPurpose;
  sourceArtifactSha256: string;
  sourcePublicationDate: string;
};

type DataRecord = Record<string, unknown>;

function readDataRecord(
  value: unknown,
  requiredKeys: readonly string[],
  allowedKeys: readonly string[],
  label: string,
): DataRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`${label} must be a plain data record`);
  }

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(`${label} must be a plain data record`);
  }

  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.some((key) => typeof key !== "string")) {
    throw new TypeError(`${label} contains unsupported symbol fields`);
  }

  const snapshot: DataRecord = Object.create(null);
  for (const key of ownKeys as string[]) {
    if (!allowedKeys.includes(key)) {
      throw new TypeError(`${label} contains unsupported field ${key}`);
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
      throw new TypeError(`${label} fields must be enumerable data properties`);
    }
    snapshot[key] = descriptor.value;
  }

  for (const key of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(snapshot, key)) {
      throw new TypeError(`${label} is missing required field ${key}`);
    }
  }
  return snapshot;
}

function assertArray(value: unknown, label: string): asserts value is readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new TypeError(`${label} must be an array`);
  }
}

function assertCanonicalString(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value.trim() !== value) {
    throw new TypeError(`${label} must be a non-empty canonical string`);
  }
}

function assertCurrencyCode(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[A-Z]{3}(?![\s\S])/.test(value)) {
    throw new TypeError("currencyCode must be exactly three uppercase ASCII letters");
  }
}

function assertNumericCode(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[0-9]{3}(?![\s\S])/.test(value)) {
    throw new TypeError("numericCode must be exactly three digits");
  }
}

function assertPurpose(value: unknown): asserts value is CurrencyRegistryPurpose {
  if (
    typeof value !== "string" ||
    !(CURRENCY_REGISTRY_PURPOSES as readonly string[]).includes(value)
  ) {
    throw new TypeError("currency registry purpose is unsupported");
  }
}

function assertSequence(value: unknown, label: string): asserts value is number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new TypeError(`${label} must be a positive safe integer`);
  }
}

function assertMinorDigits(value: unknown): asserts value is number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 4
  ) {
    throw new RangeError("minorDigits must be an integer from 0 to 4");
  }
}

function assertReleaseId(value: unknown): asserts value is string {
  assertCanonicalString(value, "releaseId");
}

function assertSnapshot(value: unknown): CurrencyRegistrySnapshot {
  const record = readDataRecord(
    value,
    ["releases", "definitions", "purposePolicies", "releaseEvents", "activationEvents"],
    ["releases", "definitions", "purposePolicies", "releaseEvents", "activationEvents"],
    "currency registry snapshot",
  );
  const rawReleases = record.releases;
  const rawDefinitions = record.definitions;
  const rawPurposePolicies = record.purposePolicies;
  const rawReleaseEvents = record.releaseEvents;
  const rawActivationEvents = record.activationEvents;
  assertArray(rawReleases, "releases");
  assertArray(rawDefinitions, "definitions");
  assertArray(rawPurposePolicies, "purposePolicies");
  assertArray(rawReleaseEvents, "releaseEvents");
  assertArray(rawActivationEvents, "activationEvents");

  const releases = rawReleases.map((item, index) => {
    const row = readDataRecord(
      item,
      ["id", "registryKey", "sourceArtifactSha256", "sourcePublicationDate"],
      ["id", "registryKey", "sourceArtifactSha256", "sourcePublicationDate"],
      `releases[${index}]`,
    );
    assertReleaseId(row.id);
    assertCanonicalString(row.registryKey, "registryKey");
    if (typeof row.sourceArtifactSha256 !== "string" || !/^[a-f0-9]{64}(?![\s\S])/.test(row.sourceArtifactSha256)) {
      throw new TypeError("sourceArtifactSha256 must be a lowercase SHA-256 digest");
    }
    if (
      typeof row.sourcePublicationDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}(?![\s\S])/.test(row.sourcePublicationDate)
    ) {
      throw new TypeError("sourcePublicationDate must be an ISO calendar date");
    }
    const sourceDate = new Date(`${row.sourcePublicationDate}T00:00:00.000Z`);
    if (!Number.isFinite(sourceDate.getTime()) || sourceDate.toISOString().slice(0, 10) !== row.sourcePublicationDate) {
      throw new TypeError("sourcePublicationDate must be a real calendar date");
    }
    return row as CurrencyRegistryRelease;
  });

  const releaseIds = new Set<string>();
  for (const release of releases) {
    if (releaseIds.has(release.id)) throw new TypeError("duplicate currency registry release ID");
    releaseIds.add(release.id);
  }

  const definitions = rawDefinitions.map((item, index) => {
    const row = readDataRecord(
      item,
      ["releaseId", "currencyCode", "numericCode", "currencyName", "minorDigits", "classification"],
      ["releaseId", "currencyCode", "numericCode", "currencyName", "minorDigits", "classification"],
      `definitions[${index}]`,
    );
    assertReleaseId(row.releaseId);
    assertCurrencyCode(row.currencyCode);
    assertNumericCode(row.numericCode);
    assertCanonicalString(row.currencyName, "currencyName");
    if (!releaseIds.has(row.releaseId)) throw new TypeError("currency definition references an unknown release");
    const classifications = [
      "ordinary_currency",
      "fund",
      "precious_metal",
      "special_purpose",
      "non_currency",
      "precision_not_applicable",
      "precision_missing",
    ];
    if (typeof row.classification !== "string" || !classifications.includes(row.classification)) {
      throw new TypeError("currency definition classification is unsupported");
    }
    if (row.minorDigits !== null) assertMinorDigits(row.minorDigits);
    if (row.classification === "ordinary_currency" && row.minorDigits === null) {
      throw new TypeError("ordinary currency definition requires a minor-unit exponent");
    }
    return row as CurrencyRegistryDefinition;
  });

  const definitionKeys = new Set<string>();
  const numericCodesByRelease = new Map<string, string>();
  for (const definition of definitions) {
    const key = JSON.stringify([definition.releaseId, definition.currencyCode]);
    if (definitionKeys.has(key)) throw new TypeError("duplicate currency definition in one release");
    definitionKeys.add(key);
    const numericKey = JSON.stringify([definition.releaseId, definition.numericCode]);
    const priorCode = numericCodesByRelease.get(numericKey);
    if (priorCode && priorCode !== definition.currencyCode) {
      throw new TypeError("numeric code maps to multiple currencies in one release");
    }
    numericCodesByRelease.set(numericKey, definition.currencyCode);
  }

  const purposePolicies = rawPurposePolicies.map((item, index) => {
    const row = readDataRecord(
      item,
      ["releaseId", "currencyCode", "purpose", "eligibility"],
      ["releaseId", "currencyCode", "purpose", "eligibility"],
      `purposePolicies[${index}]`,
    );
    assertReleaseId(row.releaseId);
    assertCurrencyCode(row.currencyCode);
    assertPurpose(row.purpose);
    if (!releaseIds.has(row.releaseId)) throw new TypeError("purpose policy references an unknown release");
    if (!definitionKeys.has(JSON.stringify([row.releaseId, row.currencyCode]))) {
      throw new TypeError("purpose policy references an unknown currency definition");
    }
    if (row.eligibility !== "eligible" && row.eligibility !== "excluded") {
      throw new TypeError("purpose policy eligibility is unsupported");
    }
    if (row.eligibility === "eligible") {
      const definition = definitions.find(
        (item) => item.releaseId === row.releaseId && item.currencyCode === row.currencyCode,
      );
      if (!definition || definition.classification !== "ordinary_currency" || definition.minorDigits === null) {
        throw new TypeError("only ordinary precision-bearing currencies can be purpose-eligible");
      }
    }
    return row as CurrencyRegistryPurposePolicy;
  });

  const policyKeys = new Set<string>();
  for (const policy of purposePolicies) {
    const key = JSON.stringify([policy.releaseId, policy.currencyCode, policy.purpose]);
    if (policyKeys.has(key)) throw new TypeError("duplicate currency purpose policy");
    policyKeys.add(key);
  }

  const releaseEvents = rawReleaseEvents.map((item, index) => {
    const row = readDataRecord(
      item,
      ["sequence", "releaseId", "eventType"],
      ["sequence", "releaseId", "eventType"],
      `releaseEvents[${index}]`,
    );
    assertSequence(row.sequence, "release event sequence");
    assertReleaseId(row.releaseId);
    if (!releaseIds.has(row.releaseId)) throw new TypeError("release event references an unknown release");
    const releaseEventTypes = ["submitted", "review_approved", "review_rejected", "suspended", "retired"];
    if (typeof row.eventType !== "string" || !releaseEventTypes.includes(row.eventType)) {
      throw new TypeError("release event type is unsupported");
    }
    return row as CurrencyRegistryReleaseEvent;
  });

  const releaseEventSequences = new Set<number>();
  for (const event of releaseEvents) {
    if (releaseEventSequences.has(event.sequence)) throw new TypeError("duplicate release event sequence");
    releaseEventSequences.add(event.sequence);
  }

  const activationEvents = rawActivationEvents.map((item, index) => {
    const row = readDataRecord(
      item,
      ["sequence", "purpose", "releaseId", "action", "approvalEventSequence"],
      ["sequence", "purpose", "releaseId", "action", "approvalEventSequence"],
      `activationEvents[${index}]`,
    );
    assertSequence(row.sequence, "activation event sequence");
    assertPurpose(row.purpose);
    assertReleaseId(row.releaseId);
    if (!releaseIds.has(row.releaseId)) throw new TypeError("activation event references an unknown release");
    if (row.action !== "activate" && row.action !== "deactivate") {
      throw new TypeError("activation event action is unsupported");
    }
    if (row.action === "activate") {
      assertSequence(row.approvalEventSequence, "activation approval event sequence");
      const approval = releaseEvents.find(
        (event) => event.sequence === row.approvalEventSequence && event.releaseId === row.releaseId && event.eventType === "review_approved",
      );
      if (!approval) throw new TypeError("activation must reference its exact release approval event");
    } else if (row.approvalEventSequence !== null) {
      throw new TypeError("deactivation event must not reference an approval event");
    }
    return row as CurrencyRegistryActivationEvent;
  });

  const activationEventSequences = new Set<number>();
  for (const event of activationEvents) {
    if (activationEventSequences.has(event.sequence)) throw new TypeError("duplicate activation event sequence");
    activationEventSequences.add(event.sequence);
  }

  return { releases, definitions, purposePolicies, releaseEvents, activationEvents };
}

/**
 * Resolve the currently activated definition for a purpose from a trusted
 * server-loaded immutable snapshot. There is intentionally no release-ID
 * argument and no fallback to Intl or hard-coded currency precision.
 */
export function resolveActiveCurrencyDefinition(
  snapshotValue: unknown,
  purposeValue: unknown,
  currencyCodeValue: unknown,
): ResolvedCurrencyDefinition {
  const snapshot = assertSnapshot(snapshotValue);
  assertPurpose(purposeValue);
  assertCurrencyCode(currencyCodeValue);
  const purpose = purposeValue;
  const currencyCode = currencyCodeValue;

  const activationEvents = snapshot.activationEvents
    .filter((event) => event.purpose === purpose)
    .sort((left, right) => right.sequence - left.sequence);
  const latestActivation = activationEvents[0];
  if (!latestActivation || latestActivation.action !== "activate") {
    throw new RangeError("no active currency-definition release exists for this purpose");
  }

  const release = snapshot.releases.find((item) => item.id === latestActivation.releaseId);
  if (!release) throw new TypeError("active currency release is missing");

  const releaseEvents = snapshot.releaseEvents
    .filter((event) => event.releaseId === release.id)
    .sort((left, right) => right.sequence - left.sequence);
  const latestReleaseEvent = releaseEvents[0];
  if (!latestReleaseEvent || latestReleaseEvent.eventType !== "review_approved") {
    throw new RangeError("currency-definition release is not currently review-approved");
  }
  if (latestReleaseEvent.sequence !== latestActivation.approvalEventSequence) {
    throw new RangeError("release approval changed after activation; explicit reactivation is required");
  }
  if (releaseEvents.some((event) => event.eventType === "retired")) {
    throw new RangeError("retired currency-definition release cannot be activated");
  }

  const definition = snapshot.definitions.find(
    (item) => item.releaseId === release.id && item.currencyCode === currencyCode,
  );
  if (!definition) throw new RangeError("currency is absent from the active definition release");
  if (definition.classification !== "ordinary_currency" || definition.minorDigits === null) {
    throw new RangeError("currency definition is not an ordinary precision-bearing currency");
  }

  const policy = snapshot.purposePolicies.find(
    (item) =>
      item.releaseId === release.id &&
      item.currencyCode === currencyCode &&
      item.purpose === purpose,
  );
  if (!policy || policy.eligibility !== "eligible") {
    throw new RangeError("currency is not eligible for the requested registry purpose");
  }

  return {
    state: "verified",
    currency: definition.currencyCode,
    numericCode: definition.numericCode,
    currencyName: definition.currencyName,
    minorDigits: definition.minorDigits,
    definitionReleaseId: release.id,
    purpose,
    sourceArtifactSha256: release.sourceArtifactSha256,
    sourcePublicationDate: release.sourcePublicationDate,
  };
}


/**
 * Resolve a definition for a persisted historical source tuple.
 *
 * This deliberately ignores the current activation pointer: suspension,
 * retirement or supersession must not change the interpretation of an
 * already-created record. The release must have immutable approval evidence,
 * and the exact release/currency/purpose policy must remain present.
 */
export function resolveHistoricalCurrencyDefinition(
  snapshotValue: unknown,
  releaseIdValue: unknown,
  purposeValue: unknown,
  currencyCodeValue: unknown,
): ResolvedCurrencyDefinition {
  const snapshot = assertSnapshot(snapshotValue);
  assertReleaseId(releaseIdValue);
  assertPurpose(purposeValue);
  assertCurrencyCode(currencyCodeValue);

  const releaseId = releaseIdValue;
  const purpose = purposeValue;
  const currencyCode = currencyCodeValue;
  const release = snapshot.releases.find((item) => item.id === releaseId);
  if (!release) throw new RangeError("persisted currency-definition release is unknown");

  const wasApproved = snapshot.releaseEvents.some(
    (event) => event.releaseId === releaseId && event.eventType === "review_approved",
  );
  if (!wasApproved) throw new RangeError("persisted currency-definition release has no approval evidence");
  const wasActivatedForPurpose = snapshot.activationEvents.some(
    (activation) =>
      activation.releaseId === releaseId &&
      activation.purpose === purpose &&
      activation.action === "activate",
  );
  if (!wasActivatedForPurpose) {
    throw new RangeError("persisted currency-definition release was never activated for this purpose");
  }

  const hasMatchingApprovedActivation = snapshot.activationEvents.some((activation) => {
    if (
      activation.releaseId !== releaseId ||
      activation.purpose !== purpose ||
      activation.action !== "activate" ||
      activation.approvalEventSequence === null
    ) {
      return false;
    }
    return snapshot.releaseEvents.some(
      (event) =>
        event.sequence === activation.approvalEventSequence &&
        event.releaseId === releaseId &&
        event.eventType === "review_approved",
    );
  });
  if (!hasMatchingApprovedActivation) {
    throw new RangeError("persisted currency-definition release has no matching approved activation evidence");
  }

  const definition = snapshot.definitions.find(
    (item) => item.releaseId === releaseId && item.currencyCode === currencyCode,
  );
  if (
    !definition ||
    definition.classification !== "ordinary_currency" ||
    definition.minorDigits === null
  ) {
    throw new RangeError("persisted currency definition is not an ordinary precision-bearing currency");
  }

  const policy = snapshot.purposePolicies.find(
    (item) =>
      item.releaseId === releaseId &&
      item.currencyCode === currencyCode &&
      item.purpose === purpose,
  );
  if (!policy || policy.eligibility !== "eligible") {
    throw new RangeError("persisted currency definition was not eligible for the requested purpose");
  }

  return {
    state: "verified",
    currency: definition.currencyCode,
    numericCode: definition.numericCode,
    currencyName: definition.currencyName,
    minorDigits: definition.minorDigits,
    definitionReleaseId: release.id,
    purpose,
    sourceArtifactSha256: release.sourceArtifactSha256,
    sourcePublicationDate: release.sourcePublicationDate,
  };
}
