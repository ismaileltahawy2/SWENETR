/**
 * Verify the browser's strongest available same-origin signal against the
 * authoritative incoming Request URL. Origin is authoritative when present;
 * Referer and Fetch Metadata are fallback signals only when Origin is absent.
 */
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
