/**
 * Compare the browser-supplied Origin with the authoritative incoming Request URL.
 * Origin identity includes scheme, host, and port; Host alone is insufficient.
 */
export function isSameOriginRequest(
  originHeader: string | null,
  requestUrl: string,
): boolean {
  if (!originHeader) return false;

  try {
    const suppliedOrigin = new URL(originHeader);
    const incomingRequest = new URL(requestUrl);

    if (
      (suppliedOrigin.protocol !== "https:" && suppliedOrigin.protocol !== "http:") ||
      (incomingRequest.protocol !== "https:" && incomingRequest.protocol !== "http:")
    ) {
      return false;
    }

    // Origin headers are serialized origins, not arbitrary URLs. Reject credentials,
    // paths, query strings, fragments, and non-canonical spellings.
    if (
      suppliedOrigin.username ||
      suppliedOrigin.password ||
      suppliedOrigin.origin !== originHeader
    ) {
      return false;
    }

    return suppliedOrigin.origin === incomingRequest.origin;
  } catch {
    return false;
  }
}
