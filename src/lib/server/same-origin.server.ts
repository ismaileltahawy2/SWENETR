/**
 * Pure request metadata helpers shared by server guards and their integration tests.
 * Same-origin checks bind browser signals to the authoritative incoming Request URL.
 */
export function normalizeRequestIp(headerValue: string | null | undefined): string | null {
  // Treat absent and whitespace-only values as unavailable, and normalize
  // harmless surrounding whitespace so one client cannot split its limiter
  // bucket across multiple textual representations of the same address.
  if (typeof headerValue !== "string") return null;
  const normalized = headerValue.trim();
  return normalized.length > 0 ? normalized : null;
}

export function isSameOriginRequest(
  originHeader: string | null,
  refererHeader: string | null,
  secFetchSiteHeader: string | null,
  requestUrl: string,
): boolean {
  try {
    const incomingRequest = new URL(requestUrl);
    if (incomingRequest.protocol !== "https:" && incomingRequest.protocol !== "http:") {
      return false;
    }

    // A browser-provided Fetch Metadata value other than same-origin is
    // contradictory to this state-changing RPC contract and must fail closed,
    // even when another header claims the request is same-origin.
    if (secFetchSiteHeader !== null && secFetchSiteHeader !== "same-origin") {
      return false;
    }

    if (originHeader !== null) {
      const suppliedOrigin = new URL(originHeader);
      if (
        (suppliedOrigin.protocol !== "https:" && suppliedOrigin.protocol !== "http:") ||
        suppliedOrigin.username ||
        suppliedOrigin.password ||
        suppliedOrigin.origin !== originHeader
      ) {
        return false;
      }
      return suppliedOrigin.origin === incomingRequest.origin;
    }

    // When Origin is absent, Referer is the remaining same-origin fallback.
    if (refererHeader !== null) {
      const referer = new URL(refererHeader);
      if (
        (referer.protocol !== "https:" && referer.protocol !== "http:") ||
        referer.username ||
        referer.password
      ) {
        return false;
      }
      return referer.origin === incomingRequest.origin;
    }

    return secFetchSiteHeader === "same-origin";
  } catch {
    return false;
  }
}