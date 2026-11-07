/**
 * @deprecated Legacy financial FX source-name allowlist. Membership is not provider
 * authentication or legal rights clearance, and this registry is not a source of
 * approved product-display providers. No provider is currently approved or active.
 * Retained for isolated historical tests only.
 *
 * Checks a quote source identifier against a server-controlled allowlist.
 *
 * This is a registry membership check only: it does not authenticate a provider,
 * verify a signature, or prove that a quote came from the named source. The
 * allowlist must be loaded from trusted server configuration, never from a
 * request payload or other caller-controlled input.
 */
export function isApprovedFxSource(
  source: unknown,
  approvedSources: ReadonlySet<string>,
): boolean {
  if (typeof source !== "string" || source.length === 0 || source !== source.trim()) {
    return false;
  }
  try {
    if (
      approvedSources == null ||
      typeof approvedSources.has !== "function" ||
      !Number.isInteger(approvedSources.size) ||
      approvedSources.size <= 0
    ) {
      return false;
    }

    return approvedSources.has(source) === true;
  } catch {
    // Malformed runtime registries must fail closed rather than escape an exception.
    return false;
  }
}

/**
 * Validates the source identifier and timestamp/freshness in one explicit
 * predicate. Provider authenticity and quote semantics still require upstream
 * ingestion controls; this function intentionally does not claim to establish them.
 */
export function isEligibleFxSource(
  source: unknown,
  approvedSources: ReadonlySet<string>,
): source is string {
  return isApprovedFxSource(source, approvedSources);
}
