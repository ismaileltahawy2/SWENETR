/**
 * Strict adapter for the offline List One review manifest.
 *
 * The output is review-only data. It deliberately has no operational release
 * ID, purpose eligibility, approval event, activation event or DB writer.
 */

export type CurrencyDefinitionSourceClassification =
  | "ordinary_currency_candidate"
  | "fund"
  | "precious_metal"
  | "special_purpose"
  | "precision_not_applicable"
  | "precision_missing"
  | "precision_out_of_policy";

export type CurrencyDefinitionReviewCandidate = {
  manifestSchemaVersion: 1;
  manifestStatus: "candidate_review_only_not_operational";
  source: {
    registryKey: "ISO4217_LIST_ONE";
    artifactPath: string;
    artifactSha256: string;
    artifactByteLength: number;
    publicationDate: string;
  };
  normalizationPolicyVersion: string;
  rowCount: number;
  distinctCurrencyCodeCount: number;
  definitions: readonly {
    currencyCode: string;
    numericCode: string | null;
    currencyName: string;
    sourceMinorDigits: number | null;
    sourceClassification: CurrencyDefinitionSourceClassification;
    candidateForOwnerReview: boolean;
    sourceRowCount: number;
    sourceCountryOrTerritoryNames: readonly string[];
  }[];
};

type RecordValue = Record<string, unknown>;

function record(value: unknown, label: string): RecordValue {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(label + " must be an object");
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(label + " must be a plain data object");
  }
  const descriptors = Object.getOwnPropertyDescriptors(value);
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (!("value" in descriptor)) throw new TypeError(label + "." + key + " must not be an accessor");
  }
  return value as RecordValue;
}

function exactKeys(value: RecordValue, keys: readonly string[], label: string): void {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw new TypeError(label + " has missing or unexpected fields");
  }
}

function nonEmptyString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0 || value.trim() !== value) {
    throw new TypeError(label + " must be a non-empty canonical string");
  }
  return value;
}

function positiveInteger(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError(label + " must be a positive safe integer");
  }
  return value;
}

function calendarDate(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(label + " must be an ISO calendar date");
  }
  const parsed = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new TypeError(label + " must be a real calendar date");
  }
  return value;
}

const SOURCE_CLASSIFICATIONS: readonly CurrencyDefinitionSourceClassification[] = [
  "ordinary_currency_candidate",
  "fund",
  "precious_metal",
  "special_purpose",
  "precision_not_applicable",
  "precision_missing",
  "precision_out_of_policy",
];

function parseDefinition(value: unknown, index: number): CurrencyDefinitionReviewCandidate["definitions"][number] {
  const label = "currency_definitions[" + index + "]";
  const row = record(value, label);
  exactKeys(row, [
    "currency_code",
    "numeric_code",
    "currency_name",
    "minor_digits",
    "source_classification",
    "candidate_for_owner_review",
    "eligible_for_commerce",
    "source_row_count",
    "source_country_or_territory_names",
  ], label);

  const currencyCode = nonEmptyString(row.currency_code, label + ".currency_code");
  if (!/^[A-Z]{3}$/.test(currencyCode)) throw new TypeError(label + ".currency_code is malformed");
  const numericCode = row.numeric_code;
  if (numericCode !== null && (typeof numericCode !== "string" || !/^[0-9]{3}$/.test(numericCode))) {
    throw new TypeError(label + ".numeric_code must be null or a three-digit source code");
  }
  const currencyName = nonEmptyString(row.currency_name, label + ".currency_name");
  const sourceMinorDigits = row.minor_digits;
  if (sourceMinorDigits !== null && (
    typeof sourceMinorDigits !== "number" ||
    !Number.isSafeInteger(sourceMinorDigits) ||
    sourceMinorDigits < 0
  )) {
    throw new TypeError(label + ".minor_digits must be null or a non-negative safe integer");
  }
  const sourceClassification = row.source_classification;
  if (
    typeof sourceClassification !== "string" ||
    !SOURCE_CLASSIFICATIONS.includes(sourceClassification as CurrencyDefinitionSourceClassification)
  ) {
    throw new TypeError(label + ".source_classification is unsupported");
  }
  const candidateForOwnerReview = sourceClassification === "ordinary_currency_candidate";
  if (row.candidate_for_owner_review !== candidateForOwnerReview) {
    throw new TypeError(label + ".candidate_for_owner_review conflicts with source classification");
  }
  if (row.eligible_for_commerce !== false) {
    throw new TypeError(label + ".eligible_for_commerce must remain false in review-only manifests");
  }
  const sourceRowCount = positiveInteger(row.source_row_count, label + ".source_row_count");
  if (!Array.isArray(row.source_country_or_territory_names) || row.source_country_or_territory_names.length === 0) {
    throw new TypeError(label + ".source_country_or_territory_names must be a non-empty array");
  }
  const names = row.source_country_or_territory_names.map((name, nameIndex) =>
    nonEmptyString(name, label + ".source_country_or_territory_names[" + nameIndex + "]"),
  );
  const sortedUniqueNames = [...new Set(names)].sort();
  if (
    sortedUniqueNames.length !== names.length ||
    sortedUniqueNames.some((name, nameIndex) => name !== names[nameIndex])
  ) {
    throw new TypeError(label + ".source country names must be unique and sorted");
  }
  if (candidateForOwnerReview && (
    sourceMinorDigits === null || sourceMinorDigits > 4 || numericCode === null
  )) {
    throw new TypeError(label + ".review candidate requires numeric code and supported known minor-unit exponent");
  }
  if (
    (sourceClassification === "precision_not_applicable" || sourceClassification === "precision_missing") &&
    sourceMinorDigits !== null
  ) {
    throw new TypeError(label + ".N.A. or missing precision must remain null");
  }
  if (sourceClassification === "precision_out_of_policy" && (
    sourceMinorDigits === null || sourceMinorDigits <= 4
  )) {
    throw new TypeError(label + ".out-of-policy precision must preserve its source value above four");
  }

  return {
    currencyCode,
    numericCode: numericCode as string | null,
    currencyName,
    sourceMinorDigits: sourceMinorDigits as number | null,
    sourceClassification: sourceClassification as CurrencyDefinitionSourceClassification,
    candidateForOwnerReview,
    sourceRowCount,
    sourceCountryOrTerritoryNames: names,
  };
}

/**
 * Validate and normalize an offline review manifest. This function cannot
 * produce a CurrencyRegistrySnapshot and therefore cannot authorize writes.
 */
export function parseCurrencyDefinitionReviewCandidate(
  value: unknown,
): CurrencyDefinitionReviewCandidate {
  const manifest = record(value, "review manifest");
  exactKeys(manifest, [
    "manifest_schema_version",
    "manifest_status",
    "source",
    "normalization_policy_version",
    "row_count",
    "distinct_currency_code_count",
    "unassigned_country_rows",
    "currency_definitions",
    "activation",
  ], "review manifest");

  if (manifest.manifest_schema_version !== 1) throw new TypeError("unsupported review manifest schema version");
  if (manifest.manifest_status !== "candidate_review_only_not_operational") {
    throw new TypeError("manifest is not marked as review-only");
  }

  const source = record(manifest.source, "manifest.source");
  exactKeys(source, [
    "registry_key",
    "artifact_path",
    "artifact_sha256",
    "artifact_byte_length",
    "publication_date",
  ], "manifest.source");
  if (source.registry_key !== "ISO4217_LIST_ONE") throw new TypeError("unsupported currency source registry");
  const artifactPath = nonEmptyString(source.artifact_path, "manifest.source.artifact_path");
  const artifactPathSegments = artifactPath.split("/");
  if (
    artifactPath.startsWith("/") ||
    artifactPath.includes("\\\\") ||
    artifactPathSegments.some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    throw new TypeError("manifest source artifact path must be repository-relative and canonical");
  }
  const artifactSha256 = source.artifact_sha256;
  if (typeof artifactSha256 !== "string" || !/^[a-f0-9]{64}$/.test(artifactSha256)) {
    throw new TypeError("manifest source artifact SHA-256 is malformed");
  }
  const artifactByteLength = positiveInteger(source.artifact_byte_length, "manifest.source.artifact_byte_length");
  const publicationDate = calendarDate(source.publication_date, "manifest.source.publication_date");

  const normalizationPolicyVersion = nonEmptyString(
    manifest.normalization_policy_version,
    "manifest.normalization_policy_version",
  );
  const rowCount = positiveInteger(manifest.row_count, "manifest.row_count");
  const distinctCurrencyCodeCount = positiveInteger(
    manifest.distinct_currency_code_count,
    "manifest.distinct_currency_code_count",
  );
  if (!Array.isArray(manifest.unassigned_country_rows)) {
    throw new TypeError("manifest.unassigned_country_rows must be an array");
  }
  const unassignedRowNumbers = new Set<number>();
  for (const [index, value] of manifest.unassigned_country_rows.entries()) {
    const label = "unassigned_country_rows[" + index + "]";
    const row = record(value, label);
    exactKeys(row, [
      "row",
      "country_or_territory",
      "currency_name",
      "currency_code",
      "numeric_code",
      "minor_units",
      "is_fund",
      "candidate_for_review",
      "exclusion_reason",
    ], label);
    const rowNumber = positiveInteger(row.row, label + ".row");
    if (rowNumber > rowCount || unassignedRowNumbers.has(rowNumber)) {
      throw new TypeError(label + ".row is outside the source or duplicated");
    }
    unassignedRowNumbers.add(rowNumber);
    nonEmptyString(row.country_or_territory, label + ".country_or_territory");
    if (row.currency_name !== null && typeof row.currency_name !== "string") {
      throw new TypeError(label + ".currency_name must be a string or null");
    }
    if (row.currency_code !== null || row.numeric_code !== null) {
      throw new TypeError(label + " must not contain an assigned currency or numeric code");
    }
    if (row.minor_units !== null && typeof row.minor_units !== "string") {
      throw new TypeError(label + ".minor_units must be a source string or null");
    }
    if (typeof row.is_fund !== "boolean" || row.candidate_for_review !== false) {
      throw new TypeError(label + " has an invalid source classification");
    }
    nonEmptyString(row.exclusion_reason, label + ".exclusion_reason");
  }
  if (!Array.isArray(manifest.currency_definitions) || manifest.currency_definitions.length === 0) {
    throw new TypeError("manifest.currency_definitions must be a non-empty array");
  }
  const definitions = manifest.currency_definitions.map(parseDefinition);
  if (definitions.length !== distinctCurrencyCodeCount) {
    throw new TypeError("manifest distinct currency count does not match normalized definitions");
  }

  const codes = new Set<string>();
  const numericCodes = new Set<string>();
  let representedSourceRows = manifest.unassigned_country_rows.length;
  let egpSeen = false;
  for (const definition of definitions) {
    if (codes.has(definition.currencyCode)) throw new TypeError("manifest contains duplicate currency codes");
    codes.add(definition.currencyCode);
    if (definition.numericCode !== null) {
      if (numericCodes.has(definition.numericCode)) throw new TypeError("manifest contains duplicate numeric codes");
      numericCodes.add(definition.numericCode);
    }
    representedSourceRows += definition.sourceRowCount;
    if (definition.currencyCode === "EGP") {
      if (definition.numericCode !== "818" || definition.sourceMinorDigits !== 2) {
        throw new TypeError("manifest EGP definition must retain numeric code 818 and exponent 2");
      }
      egpSeen = true;
    }
  }
  if (representedSourceRows !== rowCount) {
    throw new TypeError("manifest source row counts do not reconcile to total row count");
  }
  if (!egpSeen) throw new TypeError("manifest is missing the required EGP source definition");

  const activation = record(manifest.activation, "manifest.activation");
  exactKeys(activation, [
    "active",
    "release_created",
    "database_seeded",
    "commercial_currency_enablement",
  ], "manifest.activation");
  if (
    activation.active !== false ||
    activation.release_created !== false ||
    activation.database_seeded !== false ||
    activation.commercial_currency_enablement !== false
  ) {
    throw new TypeError("review manifest must not claim release creation, seeding or activation");
  }

  return {
    manifestSchemaVersion: 1,
    manifestStatus: "candidate_review_only_not_operational",
    source: {
      registryKey: "ISO4217_LIST_ONE",
      artifactPath,
      artifactSha256,
      artifactByteLength,
      publicationDate,
    },
    normalizationPolicyVersion,
    rowCount,
    distinctCurrencyCodeCount,
    definitions,
  };
}
