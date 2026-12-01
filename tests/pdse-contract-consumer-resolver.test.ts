import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { evaluateConsumerGateMigration, resolveConsumerContracts } from "../scripts/pdse-contract-consumer-resolver.mjs";

const registryEntry = (consumer_id, review_state, required_contracts = []) => ({
  consumer_id,
  review_state,
  required_contracts,
  ...(review_state === "unreviewed" ? {} : {
    reviewed_by: "test-owner",
    reviewed_at: "2026-11-11T15:00:00Z",
    review_reference: "synthetic test evidence",
  }),
});
const requirement = (contract_id = "ORDER-PERSISTENCE", version = "1.0.0") => ({
  contract_id, version,
});
const observed = (contract_id, version = "1.0.0", state = "frozen") => ({
  contract_id, version, state,
});
const registry = (...consumers) => ({ registry_id: "PDSE-CONTRACT-CONSUMER-MAP", version: "1.0.0", status: "inventory_pending", consumers });
const resolve = (consumerId, entries, observedContracts = []) =>
  resolveConsumerContracts({ consumerId, registry: registry(...entries), observedContracts });


const expectedConsumerIds = [
  "GOV", "ARC", "FIN", "DB", "BE", "API", "DSN", "UX", "UI", "SEC", "EXT", "QA", "DOC", "REL", "INT",
];

describe("PDSE checked-in consumer registry integrity", () => {
  test("registry data and schema declare the same exact consumer inventory", () => {
    const schema = JSON.parse(readFileSync(new URL("../schemas/pdse-contract-consumer-map.schema.json", import.meta.url), "utf8"));
    const checkedInRegistry = JSON.parse(readFileSync(new URL("../schemas/pdse-contract-consumer-map.json", import.meta.url), "utf8"));
    const schemaConsumerIds = schema.properties.consumers.items.properties.consumer_id.enum;
    const registryConsumerIds = checkedInRegistry.consumers.map((entry) => entry.consumer_id);

    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(schema.properties.consumers.minItems).toBe(expectedConsumerIds.length);
    expect(schema.properties.consumers.maxItems).toBe(expectedConsumerIds.length);
    expect(schemaConsumerIds).toEqual(expectedConsumerIds);
    expect(registryConsumerIds).toEqual(expectedConsumerIds);
    expect(new Set(registryConsumerIds).size).toBe(expectedConsumerIds.length);

    const exactOnceConstraints = schema.properties.consumers.allOf;
    expect(exactOnceConstraints).toHaveLength(expectedConsumerIds.length);
    for (const consumerId of expectedConsumerIds) {
      expect(exactOnceConstraints).toContainEqual({
        contains: {
          type: "object",
          properties: { consumer_id: { const: consumerId } },
          required: ["consumer_id"],
        },
        minContains: 1,
        maxContains: 1,
      });
    }
  });

  test("checked-in registry remains explicitly pending with no implied approvals", () => {
    const checkedInRegistry = JSON.parse(readFileSync(new URL("../schemas/pdse-contract-consumer-map.json", import.meta.url), "utf8"));
    expect(checkedInRegistry.registry_id).toBe("PDSE-CONTRACT-CONSUMER-MAP");
    expect(checkedInRegistry.status).toBe("inventory_pending");
    expect(checkedInRegistry.consumers.every((entry) =>
      entry.review_state === "unreviewed" && entry.required_contracts.length === 0 &&
      !("reviewed_by" in entry) && !("reviewed_at" in entry) && !("review_reference" in entry)
    )).toBe(true);
  });
});

describe("PDSE consumer-scoped contract resolver", () => {
  test("an unrelated frozen contract cannot satisfy a required contract", () => {
    const result = resolve("DB", [
      registryEntry("DB", "reviewed_requirements", [requirement()]),
    ], [observed("UNRELATED", "1.0.0", "frozen")]);
    expect(result.status).toBe("blocked_prerequisites");
    expect(result.unresolved_contracts[0].contract_id).toBe("ORDER-PERSISTENCE");
  });

  test("a missing required contract blocks only the selected consumer", () => {
    const entries = [
      registryEntry("DB", "reviewed_requirements", [requirement()]),
      registryEntry("DOC", "reviewed_none"),
    ];
    expect(resolve("DB", entries).status).toBe("blocked_prerequisites");
    expect(resolve("DOC", entries).status).toBe("clear_for_independent_review");
  });

  test("an unrelated draft contract does not block an unaffected consumer", () => {
    const result = resolve("DOC", [
      registryEntry("DOC", "reviewed_none"),
    ], [observed("UNRELATED", "1.0.0", "draft")]);
    expect(result.status).toBe("clear_for_independent_review");
  });

  test("malformed unrelated consumer entries do not contaminate the selected consumer", () => {
    const result = resolve("DOC", [
      registryEntry("DOC", "reviewed_none"),
      { consumer_id: "FIN", review_state: "unknown", required_contracts: "invalid" },
      registryEntry("FIN", "reviewed_none"),
    ]);
    expect(result.status).toBe("clear_for_independent_review");
    expect(result.consumer_id).toBe("DOC");
    expect(result.implementation_authorized).toBe(false);
  });

  test("rejects unsupported registry fields without authorizing resolution", () => {
    const valid = registry(registryEntry("DOC", "reviewed_none"));
    expect(resolveConsumerContracts({
      consumerId: "DOC",
      registry: { ...valid, unexpected: true },
      observedContracts: [],
    }).status).toBe("configuration_error");
  });

  test("rejects unsupported fields on the selected consumer entry", () => {
    const entry = { ...registryEntry("DOC", "reviewed_none"), inferred_contracts: [] };
    const result = resolve("DOC", [entry]);
    expect(result.status).toBe("configuration_error");
    expect(result.errors).toContain("Consumer entry contains unsupported fields");
    expect(result.implementation_authorized).toBe(false);
  });

  test("rejects duplicate prerequisite contract IDs even when versions differ", () => {
    const entry = registryEntry("DB", "reviewed_requirements", [
      { contract_id: "ORDER-PERSISTENCE", version: "1.0.0" },
      { contract_id: "ORDER-PERSISTENCE", version: "2.0.0" },
    ]);
    const result = resolve("DB", [entry]);
    expect(result.status).toBe("configuration_error");
    expect(result.errors).toContain("Required contract IDs must be non-empty and unique for this consumer");
    expect(result.implementation_authorized).toBe(false);
  });

  test("declares duplicate prerequisite record rejection in the consumer-map schema", () => {
    const registrySchema = JSON.parse(readFileSync(
      new URL("../schemas/pdse-contract-consumer-map.schema.json", import.meta.url),
      "utf8",
    ));
    expect(registrySchema.properties.consumers.items.properties.required_contracts.uniqueItems).toBe(true);
    expect(registrySchema.properties.consumers.items.properties.required_contracts.description)
      .toContain("uniqueness by contract_id");
  });

  test("rejects unsupported fields on required contract records", () => {
    const entry = registryEntry("DB", "reviewed_requirements", [
      { ...requirement(), inferred_from_source: true },
    ]);
    const result = resolve("DB", [entry]);
    expect(result.status).toBe("configuration_error");
    expect(result.implementation_authorized).toBe(false);
  });

  test("unrelated malformed contract evidence is ignored when no prerequisite references it", () => {
    const result = resolve("DOC", [
      registryEntry("DOC", "reviewed_none"),
    ], [null, { contract_id: "UNRELATED", version: null, state: "unknown" }]);
    expect(result.status).toBe("clear_for_independent_review");
  });

  test("reviewed_none explicitly means no contract prerequisite", () => {
    const result = resolve("UX", [registryEntry("UX", "reviewed_none")]);
    expect(result.status).toBe("clear_for_independent_review");
  });

  test("an unreviewed consumer remains blocked rather than being treated as empty", () => {
    const result = resolve("FIN", [registryEntry("FIN", "unreviewed")]);
    expect(result.status).toBe("blocked_unreviewed");
  });

  test("a missing consumer mapping is a local configuration error", () => {
    const result = resolve("API", [registryEntry("DB", "reviewed_none")]);
    expect(result.status).toBe("configuration_error");
    expect(result.implementation_authorized).toBe(false);
  });

  test("duplicate entries for a consumer are rejected", () => {
    const result = resolve("DB", [
      registryEntry("DB", "reviewed_none"),
      registryEntry("DB", "reviewed_none"),
    ]);
    expect(result.status).toBe("configuration_error");
  });

  test("rejects null and non-object prerequisite entries without throwing", () => {
    for (const malformed of [null, "ORDER-PERSISTENCE", 42, []]) {
      const result = resolve("DB", [
        registryEntry("DB", "reviewed_requirements", [malformed]),
      ]);
      expect(result.status).toBe("configuration_error");
      expect(result.implementation_authorized).toBe(false);
    }
  });

  test("duplicate observed records for a required contract are rejected", () => {
    const result = resolve("DB", [
      registryEntry("DB", "reviewed_requirements", [requirement()]),
    ], [observed("ORDER-PERSISTENCE"), observed("ORDER-PERSISTENCE")]);
    expect(result.status).toBe("configuration_error");
  });

  test("rejects malformed observed evidence for a required contract as configuration error", () => {
    const entry = registryEntry("DB", "reviewed_requirements", [requirement()]);
    expect(resolve("DB", [entry], [
      { contract_id: "ORDER-PERSISTENCE", version: "not-semver", state: "frozen" },
    ]).status).toBe("configuration_error");
    expect(resolve("DB", [entry], [
      { contract_id: "ORDER-PERSISTENCE", version: "1.0.0", state: "unknown" },
    ]).status).toBe("configuration_error");
  });

  test("version mismatch and deprecated or draft states remain blocked", () => {
    const entry = registryEntry("DB", "reviewed_requirements", [requirement()]);
    expect(resolve("DB", [entry], [observed("ORDER-PERSISTENCE", "2.0.0")]).status)
      .toBe("blocked_prerequisites");
    expect(resolve("DB", [entry], [observed("ORDER-PERSISTENCE", "1.0.0", "deprecated")]).status)
      .toBe("blocked_prerequisites");
    expect(resolve("DB", [entry], [observed("ORDER-PERSISTENCE", "1.0.0", "draft")]).status)
      .toBe("blocked_prerequisites");
  });


  test("accepts valid semantic versions and rejects malformed registry versions", () => {
    const valid = registry(registryEntry("DB", "unreviewed"));
    expect(resolveConsumerContracts({
      consumerId: "DB",
      registry: valid,
      observedContracts: [],
    }).status).toBe("blocked_unreviewed");
    expect(resolveConsumerContracts({
      consumerId: "DB",
      registry: { ...valid, version: "0.1.0" },
      observedContracts: [],
    }).status).toBe("blocked_unreviewed");
    for (const version of ["1.x.0", "01.0.0", "1.01.0", "1.0.01"]) {
      expect(resolveConsumerContracts({
        consumerId: "DB",
        registry: { ...valid, version },
        observedContracts: [],
      }).status).toBe("configuration_error");
    }
  });

  test("rejects leading-zero semantic versions in prerequisites and observed contracts", () => {
    expect(resolve("DB", [
      registryEntry("DB", "reviewed_requirements", [requirement("ORDER-PERSISTENCE", "01.0.0")]),
    ], [observed("ORDER-PERSISTENCE")]).status).toBe("configuration_error");

    expect(resolve("DB", [
      registryEntry("DB", "reviewed_requirements", [requirement()]),
    ], [observed("ORDER-PERSISTENCE", "1.01.0")]).status).toBe("configuration_error");
  });

  test("validates observed evidence even when the consumer has no prerequisites", () => {
    const result = resolveConsumerContracts({
      consumerId: "DOC",
      registry: registry(registryEntry("DOC", "reviewed_none")),
      observedContracts: null,
    });
    expect(result.status).toBe("configuration_error");
    expect(result.errors.join(" ")).toContain("observedContracts must be an array");
  });

  test("rejects review evidence attached to an unreviewed consumer", () => {
    const entry = {
      consumer_id: "DB",
      review_state: "unreviewed",
      required_contracts: [],
      reviewed_by: "someone",
    };
    expect(resolve("DB", [entry]).status).toBe("configuration_error");
  });

  test("validates review timestamps using RFC 3339 date-time syntax and offset bounds", () => {
    const validEntry = registryEntry("DB", "reviewed_none");
    const withTimestamp = (reviewed_at) => resolve("DB", [{ ...validEntry, reviewed_at }]).status;

    expect(withTimestamp("2026-11-11")).toBe("configuration_error");
    expect(withTimestamp("2026-11-11T15:00:00")).toBe("configuration_error");
    expect(withTimestamp("2026-11-11T15:00:00+05:30")).toBe("clear_for_independent_review");
    expect(withTimestamp("2026-11-11T15:00:00-04:00")).toBe("clear_for_independent_review");
    expect(withTimestamp("2026-11-11T15:00:00+14:01")).toBe("clear_for_independent_review");
    expect(withTimestamp("2026-11-11T15:00:00+23:59")).toBe("clear_for_independent_review");
    expect(withTimestamp("2026-11-11T15:00:00-23:59")).toBe("clear_for_independent_review");
    expect(withTimestamp("2026-11-11t15:00:00z")).toBe("clear_for_independent_review");
    expect(withTimestamp("2026-02-30T15:00:00Z")).toBe("configuration_error");
    expect(withTimestamp("2026-11-11T15:00:00+24:00")).toBe("configuration_error");
    expect(withTimestamp("2026-11-11T15:00:00+23:60")).toBe("configuration_error");
    expect(withTimestamp("2026-11-11T25:00:00Z")).toBe("configuration_error");
  });

  test("rejects reviewed consumers without auditable review metadata", () => {
    const entry = {
      consumer_id: "DB",
      review_state: "reviewed_none",
      required_contracts: [],
    };
    expect(resolve("DB", [entry]).status).toBe("configuration_error");
  });

  test("a frozen exact-version prerequisite clears only the contract gate", () => {
    const result = resolve("DB", [
      registryEntry("DB", "reviewed_requirements", [requirement()]),
    ], [observed("ORDER-PERSISTENCE")]);
    expect(result.status).toBe("clear_for_independent_review");
    expect(result.implementation_authorized).toBe(false);

    for (const malformedIds of ["DB", null, 42]) {
      const malformed = evaluateConsumerGateMigration({
        requiredConsumerIds: malformedIds,
        parityConsumerIds: ["DB"],
        legacyBlockedWorkstreams: ["DB"],
        registry: reviewedRegistry(["DB"]),
        observedContracts: [],
      });
      expect(malformed.status).toBe("configuration_error");
      expect(malformed.implementation_authorized).toBe(false);
    }
  });
});


describe("PDSE consumer-gate migration evaluator", () => {
  const ids = ["DB", "BE", "UI", "DOC"];
  const reviewedRegistry = (blockedIds) => ({
    registry_id: "PDSE-CONTRACT-CONSUMER-MAP",
    version: "1.0.0",
    status: "reviewed",
    consumers: ids.map((consumer_id) => ({
      consumer_id,
      review_state: blockedIds.includes(consumer_id) ? "reviewed_requirements" : "reviewed_none",
      required_contracts: blockedIds.includes(consumer_id)
        ? [{ contract_id: `REQUIRED-${consumer_id}`, version: "1.0.0" }]
        : [],
      reviewed_by: "test-reviewer",
      reviewed_at: "2026-11-11T17:00:00Z",
      review_reference: "test-only migration parity fixture",
    })),
  });

  const evaluate = (registry, legacyBlocked, selected = ids) =>
    evaluateConsumerGateMigration({
      requiredConsumerIds: ids,
      parityConsumerIds: selected,
      legacyBlockedWorkstreams: legacyBlocked,
      registry,
      observedContracts: [],
    });

  test("does not declare readiness while any consumer remains unreviewed", () => {
    const registry = reviewedRegistry(["DB"]);
    registry.status = "inventory_pending";
    registry.consumers[2] = {
      consumer_id: "UI",
      review_state: "unreviewed",
      required_contracts: [],
    };
    const result = evaluate(registry, ["DB"]);
    expect(result.status).toBe("not_ready");
    expect(result.unreviewed_consumers).toContain("UI");
    expect(result.implementation_authorized).toBe(false);
  });

  test("confirms parity only when all consumers are reviewed and blocked sets match", () => {
    const result = evaluate(reviewedRegistry(["DB", "UI"]), ["DB", "UI"]);
    expect(result.status).toBe("parity_confirmed");
    expect(result.missing_from_consumer_gate).toEqual([]);
    expect(result.extra_in_consumer_gate).toEqual([]);
    expect(result.implementation_authorized).toBe(false);
  });

  test("reports a consumer gate that blocks fewer workstreams than legacy", () => {
    const result = evaluate(reviewedRegistry(["DB"]), ["DB", "UI"]);
    expect(result.status).toBe("parity_mismatch");
    expect(result.missing_from_consumer_gate).toEqual(["UI"]);
    expect(result.extra_in_consumer_gate).toEqual([]);
  });

  test("reports a consumer gate that blocks more workstreams than legacy", () => {
    const result = evaluate(reviewedRegistry(["DB", "UI"]), ["DB"]);
    expect(result.status).toBe("parity_mismatch");
    expect(result.missing_from_consumer_gate).toEqual([]);
    expect(result.extra_in_consumer_gate).toEqual(["UI"]);
  });

  test("fails closed on missing consumer records", () => {
    const registry = reviewedRegistry(["DB"]);
    registry.consumers = registry.consumers.filter((entry) => entry.consumer_id !== "UI");
    const result = evaluate(registry, ["DB"]);
    expect(result.status).toBe("not_ready");
    expect(result.unreviewed_consumers).toContain("UI");
    expect(result.unresolved_consumers).toContain("UI");
    expect(result.implementation_authorized).toBe(false);
  });

  test("fails closed on duplicate consumer records even when inventory length is unchanged", () => {
    const registry = reviewedRegistry(["DB"]);
    registry.consumers = registry.consumers.filter((entry) => entry.consumer_id !== "UI");
    registry.consumers.push({
      consumer_id: "DB",
      review_state: "reviewed_none",
      required_contracts: [],
      reviewed_by: "test-reviewer",
      reviewed_at: "2026-11-11T17:00:00Z",
      review_reference: "duplicate test entry",
    });

    const result = evaluate(registry, ["DB"]);
    expect(result.status).toBe("not_ready");
    expect(result.unreviewed_consumers).toContain("DB");
    expect(result.unreviewed_consumers).toContain("UI");
    expect(result.configuration_errors.some((error) => error.startsWith("DB:"))).toBe(true);
    expect(result.unresolved_consumers).toContain("DB");
    expect(result.unresolved_consumers).toContain("UI");
    expect(result.implementation_authorized).toBe(false);
  });

  test("fails closed on malformed consumer records", () => {
    const registry = reviewedRegistry(["DB"]);
    registry.consumers = registry.consumers.map((entry) =>
      entry.consumer_id === "UI"
        ? { ...entry, review_state: "approved_without_evidence" }
        : entry
    );

    const result = evaluate(registry, ["DB"]);
    expect(result.status).toBe("not_ready");
    expect(result.configuration_errors.some((error) => error.startsWith("UI:"))).toBe(true);
    expect(result.unresolved_consumers).toContain("UI");
    expect(result.implementation_authorized).toBe(false);
  });

  test("requires auditable review evidence for consumers outside the current change scope", () => {
    const registry = reviewedRegistry(["DB"]);
    registry.consumers = registry.consumers.map((entry) =>
      entry.consumer_id === "DOC"
        ? { ...entry, reviewed_at: undefined, review_reference: undefined }
        : entry
    );
    const result = evaluate(registry, ["DB"], ["DB"]);
    expect(result.status).toBe("not_ready");
    expect(result.configuration_errors.some((error) => error.startsWith("DOC:"))).toBe(true);
    expect(result.consumer_blocked_workstreams).toEqual(["DB"]);
  });

  test("compares legacy parity only within the explicitly selected consumer scope", () => {
    const result = evaluate(
      reviewedRegistry(["DB", "UI"]),
      ["DB", "UI"],
      ["DB"],
    );
    expect(result.status).toBe("parity_confirmed");
    expect(result.legacy_blocked_workstreams).toEqual(["DB", "UI"]);
    expect(result.consumer_blocked_workstreams).toEqual(["DB"]);
    expect(result.missing_from_consumer_gate).toEqual([]);
    expect(result.extra_in_consumer_gate).toEqual([]);
    expect(result.implementation_authorized).toBe(false);
  });

  test("rejects extra or malformed registry inventory instead of silently ignoring it", () => {
    const extra = reviewedRegistry(["DB"]);
    extra.consumers.push({
      consumer_id: "UNLISTED",
      review_state: "reviewed_none",
      required_contracts: [],
      reviewed_by: "test-reviewer",
      reviewed_at: "2026-11-11T17:00:00Z",
      review_reference: "unexpected registry entry",
    });
    expect(evaluate(extra, ["DB"]).status).toBe("not_ready");

    const malformed = reviewedRegistry(["DB"]);
    malformed.consumers = null;
    const result = evaluate(malformed, ["DB"]);
    expect(result.status).toBe("not_ready");
    expect(result.configuration_errors).toContain("Registry consumers must be an array");
  });

  test("rejects legacy blocked IDs outside the required consumer inventory", () => {
    const result = evaluateConsumerGateMigration({
      requiredConsumerIds: ids,
      parityConsumerIds: ids,
      legacyBlockedWorkstreams: ["DB", "UNLISTED"],
      registry: reviewedRegistry(["DB"]),
      observedContracts: [],
    });
    expect(result.status).toBe("configuration_error");
    expect(result.implementation_authorized).toBe(false);
  });

  test("rejects whitespace-padded migration identifiers", () => {
    const result = evaluateConsumerGateMigration({
      requiredConsumerIds: ["DB "],
      parityConsumerIds: ["DB "],
      legacyBlockedWorkstreams: [],
      registry: reviewedRegistry([]),
      observedContracts: [],
    });
    expect(result.status).toBe("configuration_error");
    expect(result.implementation_authorized).toBe(false);
  });

  test("rejects an empty parity scope instead of confirming vacuous parity", () => {
    const result = evaluateConsumerGateMigration({
      requiredConsumerIds: ids,
      parityConsumerIds: [],
      legacyBlockedWorkstreams: [],
      registry: reviewedRegistry([]),
      observedContracts: [],
    });
    expect(result.status).toBe("configuration_error");
    expect(result.implementation_authorized).toBe(false);
  });

  test("rejects malformed evaluator inputs without authorizing implementation", () => {
    const result = evaluateConsumerGateMigration({
      requiredConsumerIds: ["DB", "DB"],
      parityConsumerIds: ["DB"],
      legacyBlockedWorkstreams: ["DB"],
      registry: reviewedRegistry(["DB"]),
      observedContracts: [],
    });
    expect(result.status).toBe("configuration_error");
    expect(result.implementation_authorized).toBe(false);
  });
});
