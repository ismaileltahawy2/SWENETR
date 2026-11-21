import { describe, expect, test } from "bun:test";
import { parseCurrencyDefinitionReviewCandidate } from "../src/lib/commerce/currency-definition-candidate";

function definition(overrides: Record<string, unknown> = {}) {
  return {
    currency_code: "EGP",
    numeric_code: "818",
    currency_name: "Egyptian Pound",
    minor_digits: 2,
    source_classification: "ordinary_currency_candidate",
    candidate_for_owner_review: true,
    eligible_for_commerce: false,
    source_row_count: 1,
    source_country_or_territory_names: ["EGYPT"],
    ...overrides,
  };
}

function manifest(overrides: Record<string, unknown> = {}) {
  return {
    manifest_schema_version: 1,
    manifest_status: "candidate_review_only_not_operational",
    source: {
      registry_key: "ISO4217_LIST_ONE",
      artifact_path: "data/reference/iso-4217/list-one.xml",
      artifact_sha256: "a".repeat(64),
      artifact_byte_length: 47491,
      publication_date: "2026-09-17",
    },
    normalization_policy_version: "iso4217-list-one-review-v1",
    row_count: 5,
    distinct_currency_code_count: 3,
    unassigned_country_rows: [
      {
        row: 5,
        country_or_territory: "ANTARCTICA",
        currency_name: "No universal currency",
        currency_code: null,
        numeric_code: null,
        minor_units: null,
        is_fund: false,
        candidate_for_review: false,
        exclusion_reason: "missing_currency_or_numeric_code",
      },
    ],
    currency_definitions: [
      definition(),
      definition({
        currency_code: "JPY",
        numeric_code: "392",
        currency_name: "Yen",
        minor_digits: 0,
        source_row_count: 2,
        source_country_or_territory_names: ["JAPAN", "UNITED STATES"],
      }),
      definition({
        currency_code: "XAU",
        numeric_code: "959",
        currency_name: "Gold",
        minor_digits: null,
        source_classification: "precious_metal",
        candidate_for_owner_review: false,
        source_country_or_territory_names: ["WORLD"],
      }),
    ],
    activation: {
      active: false,
      release_created: false,
      database_seeded: false,
      commercial_currency_enablement: false,
    },
    ...overrides,
  };
}

describe("currency definition review candidate adapter", () => {
  test("normalizes source definitions without creating a release or enabling commerce", () => {
    const result = parseCurrencyDefinitionReviewCandidate(manifest());

    expect(result.manifestStatus).toBe("candidate_review_only_not_operational");
    expect(result.source.artifactSha256).toBe("a".repeat(64));
    expect(result.source.publicationDate).toBe("2026-09-17");
    expect(result.definitions[0]).toMatchObject({
      currencyCode: "EGP",
      numericCode: "818",
      sourceMinorDigits: 2,
      candidateForOwnerReview: true,
    });
    expect(result.definitions[1]).toMatchObject({
      currencyCode: "JPY",
      sourceMinorDigits: 0,
      sourceRowCount: 2,
    });
    expect(result.definitions[2]).toMatchObject({
      currencyCode: "XAU",
      sourceMinorDigits: null,
      sourceClassification: "precious_metal",
      candidateForOwnerReview: false,
    });
    expect("releaseId" in result).toBe(false);
    expect(result.definitions.every((item) => !("eligibility" in item))).toBe(true);
  });

  test("preserves source precision outside the operational storage policy without coercion", () => {
    const baseDefinitions = manifest().currency_definitions as Record<string, unknown>[];
    const candidate = parseCurrencyDefinitionReviewCandidate(manifest({
      row_count: 6,
      distinct_currency_code_count: 4,
      currency_definitions: [
        ...baseDefinitions,
        definition({
          currency_code: "ZZZ",
          numeric_code: "999",
          currency_name: "Source Precision Five",
          minor_digits: 5,
          source_classification: "precision_out_of_policy",
          candidate_for_owner_review: false,
          source_country_or_territory_names: ["TEST TERRITORY"],
        }),
      ],
    }));
    expect(candidate.definitions.find((item) => item.currencyCode === "ZZZ")?.sourceMinorDigits).toBe(5);
  });

  test("rejects any operational activation claim", () => {
    expect(() => parseCurrencyDefinitionReviewCandidate(manifest({
      activation: {
        active: true,
        release_created: false,
        database_seeded: false,
        commercial_currency_enablement: false,
      },
    }))).toThrow("must not claim release creation, seeding or activation");
  });

  test("rejects malformed unassigned source-row evidence", () => {
    const baseRows = manifest().unassigned_country_rows as Record<string, unknown>[];
    expect(() => parseCurrencyDefinitionReviewCandidate(manifest({
      unassigned_country_rows: [
        { ...baseRows[0], candidate_for_review: true },
      ],
    }))).toThrow("invalid source classification");
  });

  test("rejects source row-count drift and duplicate numeric mappings", () => {
    expect(() => parseCurrencyDefinitionReviewCandidate(manifest({ row_count: 99 })))
      .toThrow("source row counts do not reconcile");

    const baseDefinitions = manifest().currency_definitions as Record<string, unknown>[];
    expect(() => parseCurrencyDefinitionReviewCandidate(manifest({
      currency_definitions: [
        baseDefinitions[0],
        definition({
          currency_code: "JPY",
          numeric_code: "818",
          currency_name: "Yen",
          minor_digits: 0,
          source_country_or_territory_names: ["JAPAN"],
        }),
        baseDefinitions[2],
      ],
    }))).toThrow("duplicate numeric codes");
  });

  test("rejects invalid EGP provenance and non-canonical source paths", () => {
    const baseDefinitions = manifest().currency_definitions as Record<string, unknown>[];
    expect(() => parseCurrencyDefinitionReviewCandidate(manifest({
      currency_definitions: [
        definition({ numeric_code: "999" }),
        baseDefinitions[1],
        baseDefinitions[2],
      ],
    }))).toThrow("EGP definition must retain numeric code 818 and exponent 2");

    const baseSource = manifest().source as Record<string, unknown>;
    expect(() => parseCurrencyDefinitionReviewCandidate(manifest({
      source: {
        ...baseSource,
        artifact_path: "../outside.xml",
      },
    }))).toThrow("repository-relative");
  });

  test("rejects accessor-backed manifest properties", () => {
    const hostile = manifest();
    Object.defineProperty(hostile, "row_count", {
      enumerable: true,
      get() {
        throw new Error("getter must not execute");
      },
    });
    expect(() => parseCurrencyDefinitionReviewCandidate(hostile)).toThrow("must not be an accessor");
  });
});
