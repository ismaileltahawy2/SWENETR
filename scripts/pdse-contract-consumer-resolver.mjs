import { isSemanticVersion } from "./pdse-semver.mjs";
const REVIEW_STATES = new Set(["unreviewed", "reviewed_none", "reviewed_requirements"]);
const CONTRACT_STATES = new Set(["draft", "frozen", "deprecated"]);
const REGISTRY_KEYS = new Set(["registry_id", "version", "status", "consumers"]);
const CONSUMER_KEYS = new Set(["consumer_id", "review_state", "required_contracts", "reviewed_by", "reviewed_at", "review_reference"]);
const REQUIREMENT_KEYS = new Set(["contract_id", "version"]);

function hasOnlyKeys(value, allowed) {
  return Object.keys(value).every((key) => allowed.has(key));
}

function isReviewTimestamp(value) {
  const match = typeof value === "string"
    ? value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/i)
    : null;
  if (!match) return false;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText,
    offsetHourText, offsetMinuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const offsetHour = offsetHourText === undefined ? 0 : Number(offsetHourText);
  const offsetMinute = offsetMinuteText === undefined ? 0 : Number(offsetMinuteText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  return month >= 1 && month <= 12 &&
    day >= 1 && day <= daysInMonth[month - 1] &&
    hour <= 23 && minute <= 59 && second <= 59 &&
    offsetHour <= 23 && offsetMinute <= 59 &&
    Number.isFinite(Date.parse(value));
}

function result(status, details = {}) {
  return {
    consumer_id: details.consumer_id ?? null,
    status,
    unresolved_contracts: details.unresolved_contracts ?? [],
    errors: details.errors ?? [],
    implementation_authorized: false,
  };
}

/**
 * Resolve only one consumer's prerequisites. Unrelated manifest contracts
 * are deliberately ignored. This function is advisory and never authorizes work.
 */
export function resolveConsumerContracts({ consumerId, registry, observedContracts }) {
  if (typeof consumerId !== "string" || !consumerId.trim()) {
    return result("configuration_error", { errors: ["consumerId must be a non-empty string"] });
  }
  if (!registry || typeof registry !== "object" || !Array.isArray(registry.consumers)) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["registry.consumers must be an array"],
    });
  }
  if (!hasOnlyKeys(registry, REGISTRY_KEYS)) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["Registry contains unsupported fields"],
    });
  }
  if (registry.registry_id !== "PDSE-CONTRACT-CONSUMER-MAP" ||
      typeof registry.version !== "string" || !isSemanticVersion(registry.version) ||
      !["inventory_pending", "reviewed"].includes(registry.status)) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["Registry identity, semantic version, or lifecycle status is invalid"],
    });
  }
  if (registry.status === "reviewed" &&
      registry.consumers.some((entry) => entry?.review_state === "unreviewed")) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["A registry marked reviewed cannot contain unreviewed consumers"],
    });
  }
  if (!Array.isArray(observedContracts)) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["observedContracts must be an array"],
    });
  }

  const matches = registry.consumers.filter((entry) => entry?.consumer_id === consumerId);
  if (matches.length !== 1) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: [matches.length === 0
        ? `No registry entry exists for consumer ${consumerId}`
        : `Duplicate registry entries exist for consumer ${consumerId}`],
    });
  }

  const consumer = matches[0];
  if (!hasOnlyKeys(consumer, CONSUMER_KEYS)) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["Consumer entry contains unsupported fields"],
    });
  }
  if (!REVIEW_STATES.has(consumer.review_state)) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["Consumer review_state is missing or unsupported"],
    });
  }
  if (!Array.isArray(consumer.required_contracts)) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["Consumer required_contracts must be an array"],
    });
  }

  const requirements = consumer.required_contracts;
  if (requirements.some((item) =>
    item === null || typeof item !== "object" || Array.isArray(item) ||
    !hasOnlyKeys(item, REQUIREMENT_KEYS)
  )) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["Every required contract entry must be an object"],
    });
  }
  const requiredIds = requirements.map((item) => item.contract_id);
  if (requiredIds.some((id) => typeof id !== "string" || !id.trim()) ||
      new Set(requiredIds).size !== requiredIds.length) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["Required contract IDs must be non-empty and unique for this consumer"],
    });
  }
  if (requirements.some((item) => typeof item.version !== "string" || !isSemanticVersion(item.version))) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["Every required contract must declare a semantic version"],
    });
  }

  if (consumer.review_state === "unreviewed") {
    if (requirements.length !== 0) {
      return result("configuration_error", {
        consumer_id: consumerId,
        errors: ["An unreviewed consumer cannot declare active requirements"],
      });
    }
    if (consumer.reviewed_by !== undefined ||
        consumer.reviewed_at !== undefined || consumer.review_reference !== undefined) {
      return result("configuration_error", {
        consumer_id: consumerId,
        errors: ["Unreviewed consumers cannot carry review evidence"],
      });
    }
    return result("blocked_unreviewed", {
      consumer_id: consumerId,
      errors: ["Consumer prerequisites have not been reviewed"],
    });
  }
  if (typeof consumer.reviewed_by !== "string" || !consumer.reviewed_by.trim() ||
      typeof consumer.review_reference !== "string" || !consumer.review_reference.trim() ||
      !isReviewTimestamp(consumer.reviewed_at)) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["Reviewed consumers require reviewed_by, reviewed_at, and review_reference evidence"],
    });
  }

  if (consumer.review_state === "reviewed_none" && requirements.length !== 0) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["reviewed_none consumers must have an empty required_contracts list"],
    });
  }
  if (consumer.review_state === "reviewed_requirements" && requirements.length === 0) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: ["reviewed_requirements consumers must declare at least one prerequisite"],
    });
  }

  const observedForRequired = observedContracts.filter((contract) =>
    requirements.some((required) => required.contract_id === contract?.contract_id)
  );
  const duplicateObserved = requirements
    .filter((required) => observedForRequired.filter((item) => item.contract_id === required.contract_id).length > 1)
    .map((required) => required.contract_id);
  if (duplicateObserved.length > 0) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: [`Duplicate observed records for required contracts: ${duplicateObserved.join(", ")}`],
    });
  }

  const malformedObserved = requirements.flatMap((required) => {
    const actual = observedForRequired.find((item) => item.contract_id === required.contract_id);
    if (!actual) return [];
    if (typeof actual.version !== "string" || !isSemanticVersion(actual.version) ||
        !CONTRACT_STATES.has(actual.state)) {
      return [required.contract_id];
    }
    return [];
  });
  if (malformedObserved.length > 0) {
    return result("configuration_error", {
      consumer_id: consumerId,
      errors: [`Malformed observed contract evidence: ${malformedObserved.join(", ")}`],
    });
  }

  const unresolved = requirements.filter((required) => {
    const actual = observedForRequired.find((item) => item.contract_id === required.contract_id);
    return !actual ||
      actual.version !== required.version ||
      !CONTRACT_STATES.has(actual.state) ||
      actual.state !== "frozen";
  }).map((required) => {
    const actual = observedForRequired.find((item) => item.contract_id === required.contract_id);
    return {
      contract_id: required.contract_id,
      required_version: required.version,
      observed_version: actual?.version ?? null,
      observed_state: actual?.state ?? "missing",
    };
  });

  if (unresolved.length > 0) {
    return result("blocked_prerequisites", {
      consumer_id: consumerId,
      unresolved_contracts: unresolved,
    });
  }
  return result("clear_for_independent_review", { consumer_id: consumerId });
}


/**
 * Evaluate whether consumer-scoped gates can replace the legacy global gate.
 * Every registered consumer must be reviewed, and the selected consumers'
 * blocked set must exactly match the legacy set. This is diagnostic only.
 */
export function evaluateConsumerGateMigration({
  requiredConsumerIds,
  parityConsumerIds,
  legacyBlockedWorkstreams,
  registry,
  observedContracts,
}) {
  const requiredIdsValid = Array.isArray(requiredConsumerIds) &&
    requiredConsumerIds.length > 0 &&
    requiredConsumerIds.every((id) => typeof id === "string" && id.trim() === id) &&
    new Set(requiredConsumerIds).size === requiredConsumerIds.length;
  const parityIdsValid = Array.isArray(parityConsumerIds) &&
    parityConsumerIds.length > 0 &&
    parityConsumerIds.every((id) => requiredConsumerIds?.includes(id)) &&
    new Set(parityConsumerIds).size === parityConsumerIds.length;
  const legacyIdsValid = Array.isArray(legacyBlockedWorkstreams) &&
    legacyBlockedWorkstreams.every((id) =>
      typeof id === "string" && id.trim() === id &&
      Array.isArray(requiredConsumerIds) && requiredConsumerIds.includes(id)
    ) &&
    new Set(legacyBlockedWorkstreams).size === legacyBlockedWorkstreams.length;
  if (!requiredIdsValid || !parityIdsValid || !legacyIdsValid) {
    return {
      status: "configuration_error",
      unreviewed_consumers: [],
      configuration_errors: ["Migration inputs must contain unique, valid consumer IDs and blocked workstream IDs"],
      legacy_blocked_workstreams: [],
      consumer_blocked_workstreams: [],
      missing_from_consumer_gate: [],
      extra_in_consumer_gate: [],
      implementation_authorized: false,
    };
  }

  const registryConsumers = Array.isArray(registry?.consumers) ? registry.consumers : [];
  const unreviewedConsumers = requiredConsumerIds.filter((id) => {
    const entry = registryConsumers.filter((item) => item?.consumer_id === id);
    return entry.length !== 1 || entry[0].review_state === "unreviewed";
  });
  const allResolutions = requiredConsumerIds.map((consumerId) =>
    resolveConsumerContracts({ consumerId, registry, observedContracts })
  );
  const selectedResolutions = allResolutions.filter((item) =>
    parityConsumerIds.includes(item.consumer_id)
  );
  const configurationErrors = allResolutions
    .filter((item) => item.status === "configuration_error")
    .flatMap((item) => item.errors.map((error) => `${item.consumer_id}: ${error}`));
  if (!Array.isArray(registry?.consumers)) {
    configurationErrors.push("Registry consumers must be an array");
  } else {
    const unknownConsumers = registryConsumers
      .filter((entry) => !requiredConsumerIds.includes(entry?.consumer_id))
      .map((entry) => entry?.consumer_id ?? "<missing consumer_id>");
    if (registryConsumers.length !== requiredConsumerIds.length || unknownConsumers.length > 0) {
      configurationErrors.push("Registry consumer inventory must exactly match the required consumer IDs");
    }
  }
  const unresolvedConsumers = allResolutions
    .filter((item) => !["clear_for_independent_review", "blocked_prerequisites"].includes(item.status))
    .map((item) => item.consumer_id);
  const consumerBlocked = selectedResolutions
    .filter((item) => item.status === "blocked_prerequisites")
    .map((item) => item.consumer_id)
    .sort();
  // Compare only the legacy blockers inside the explicitly selected parity scope.
  // Blockers outside that scope remain visible in the full legacy list, but cannot
  // create a false mismatch for a comparison that did not select those consumers.
  const legacyBlocked = [...legacyBlockedWorkstreams].sort();
  const legacyBlockedInParityScope = legacyBlocked.filter((id) => parityConsumerIds.includes(id));
  const missingFromConsumer = legacyBlockedInParityScope.filter((id) => !consumerBlocked.includes(id));
  const extraInConsumer = consumerBlocked.filter((id) => !legacyBlockedInParityScope.includes(id));
  const registryReviewed = registry?.status === "reviewed";
  const reviewComplete = registryReviewed &&
    unreviewedConsumers.length === 0 &&
    unresolvedConsumers.length === 0 &&
    configurationErrors.length === 0;
  const parityMatches = missingFromConsumer.length === 0 && extraInConsumer.length === 0;

  return {
    status: !reviewComplete
      ? "not_ready"
      : parityMatches
        ? "parity_confirmed"
        : "parity_mismatch",
    unreviewed_consumers: unreviewedConsumers,
    unresolved_consumers: unresolvedConsumers,
    configuration_errors: configurationErrors,
    legacy_blocked_workstreams: legacyBlocked,
    consumer_blocked_workstreams: consumerBlocked,
    missing_from_consumer_gate: missingFromConsumer,
    extra_in_consumer_gate: extraInConsumer,
    implementation_authorized: false,
  };
}
