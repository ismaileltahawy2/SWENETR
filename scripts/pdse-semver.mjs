const SEMVER_PATTERN = /^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)$/;

export function isSemanticVersion(value) {
  return typeof value === "string" && SEMVER_PATTERN.test(value);
}
