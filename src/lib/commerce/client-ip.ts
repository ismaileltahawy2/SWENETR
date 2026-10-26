/**
 * Validate a single IP address supplied by the trusted Cloudflare edge header.
 * Deliberately rejects hostnames, ports, comma-separated proxy chains, and zone IDs.
 */
export function isValidClientIp(value: string): boolean {
  const ip = value.trim();
  if (!ip || ip.length > 45 || ip.includes("%")) return false;

  // Strict dotted-decimal IPv4; reject hostnames, ports, lists, and ambiguous forms.
  if (!ip.includes(":")) {
    const parts = ip.split(".");
    return parts.length === 4 && parts.every((part) =>
      /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255
    );
  }

  // IPv6 validation without Node-only networking APIs (this runs on Workers).
  if (!/^[0-9a-fA-F:]+$/.test(ip) || ip.includes(":::")) return false;
  if ((ip.startsWith(":") && !ip.startsWith("::")) ||
      (ip.endsWith(":") && !ip.endsWith("::"))) return false;
  const doubleColon = ip.indexOf("::");
  if (doubleColon !== -1 && ip.indexOf("::", doubleColon + 2) !== -1) return false;
  const groups = ip.split(":").filter(Boolean);
  if (!groups.every((group) => /^[0-9a-fA-F]{1,4}$/.test(group))) return false;
  return doubleColon === -1 ? groups.length === 8 : groups.length < 8;
}
