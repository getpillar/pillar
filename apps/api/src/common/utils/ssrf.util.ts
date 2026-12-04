import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class SsrfValidationError extends Error {
  public readonly code = "SSRF_BLOCKED";
  public readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "SsrfValidationError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export const ERP_ALLOWED_API_HOSTS: Readonly<
  Record<string, ReadonlySet<string>>
> = Object.freeze({
  quickbooks_online: new Set([
    "quickbooks.api.intuit.com",
    "sandbox-quickbooks.api.intuit.com",
  ]),
});

export const ERP_ALLOWED_OAUTH_HOSTS: Readonly<
  Record<string, ReadonlySet<string>>
> = Object.freeze({
  quickbooks_online: new Set(["oauth.platform.intuit.com"]),
});

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return null;
  }
  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (octet < 0 || octet > 255) {
      return null;
    }
    result = ((result << 8) | octet) >>> 0;
  }
  return result;
}

function isBlockedIpv4(ip: string): boolean {
  const addr = parseIpv4ToInt(ip);
  if (addr === null) {
    return true;
  }

  const inCidr = (network: number, maskBits: number): boolean => {
    const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
    return (addr & mask) === (network & mask);
  };

  return (
    inCidr(0x00000000, 8) || // 0.0.0.0/8 (This network)
    inCidr(0x0a000000, 8) || // 10.0.0.0/8 (RFC 1918)
    inCidr(0x64400000, 10) || // 100.64.0.0/10 (CGNAT RFC 6598)
    inCidr(0x7f000000, 8) || // 127.0.0.0/8 (Loopback)
    inCidr(0xa9fe0000, 16) || // 169.254.0.0/16 (Link-local / Cloud IMDS)
    inCidr(0xac100000, 12) || // 172.16.0.0/12 (RFC 1918 / Docker)
    inCidr(0xc0000000, 24) || // 192.0.0.0/24 (IETF Protocol)
    inCidr(0xc0000200, 24) || // 192.0.2.0/24 (TEST-NET-1)
    inCidr(0xc0a80000, 16) || // 192.168.0.0/16 (RFC 1918)
    inCidr(0xc6120000, 15) || // 198.18.0.0/15 (Benchmarking)
    inCidr(0xc6336400, 24) || // 198.51.100.0/24 (TEST-NET-2)
    inCidr(0xcb007100, 24) || // 203.0.113.0/24 (TEST-NET-3)
    inCidr(0xe0000000, 4) || // 224.0.0.0/4 (Multicast)
    inCidr(0xf0000000, 4) // 240.0.0.0/4 (Reserved / Broadcast)
  );
}

function expandIpv6(ip: string): number[] | null {
  const zoneIndex = ip.indexOf("%");
  const cleanIp = zoneIndex === -1 ? ip : ip.slice(0, zoneIndex);

  const doubleColonParts = cleanIp.split("::");
  if (doubleColonParts.length > 2) {
    return null;
  }

  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return [];
    const tokens = segment.split(":");
    const groups: number[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens.at(i)!;
      if (token.includes(".")) {
        // IPv4-embedded suffix must be the last token
        if (i !== tokens.length - 1) {
          return null;
        }
        const ipv4Int = parseIpv4ToInt(token);
        if (ipv4Int === null) {
          return null;
        }
        groups.push((ipv4Int >>> 16) & 0xffff, ipv4Int & 0xffff);
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(token)) {
          return null;
        }
        groups.push(parseInt(token, 16));
      }
    }
    return groups;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseGroups(doubleColonParts[0]!);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseGroups(doubleColonParts[0]!);
  const right = parseGroups(doubleColonParts[1]!);
  if (!left || !right) {
    return null;
  }

  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv6(ip: string): boolean {
  const groups = expandIpv6(ip);
  if (!groups) {
    return true;
  }

  const isUnspecified = groups.every((g) => g === 0);
  const isLoopback =
    groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
  if (isUnspecified || isLoopback) {
    return true;
  }

  // IPv4-mapped IPv6 ::ffff:0:0/96 or IPv4-compatible ::/96
  const isIpv4Mapped =
    groups.slice(0, 5).every((g) => g === 0) &&
    (groups[5] === 0xffff || groups[5] === 0x0000);
  if (isIpv4Mapped) {
    const hi = groups[6]!;
    const lo = groups[7]!;
    const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isBlockedIpv4(ipv4);
  }

  const first = groups[0]!;
  // fc00::/7 (Unique Local Address)
  if ((first & 0xfe00) === 0xfc00) {
    return true;
  }
  // fe80::/10 (Link-local)
  if ((first & 0xffc0) === 0xfe80) {
    return true;
  }
  // ff00::/8 (Multicast)
  if ((first & 0xff00) === 0xff00) {
    return true;
  }
  // 64:ff9b::/96 (NAT64) & 64:ff9b:1::/48
  if (groups[0] === 0x0064 && groups[1] === 0xff9b) {
    return true;
  }
  // 100::/64 (Discard)
  if (
    groups[0] === 0x0100 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0
  ) {
    return true;
  }
  // 2001:db8::/32 (Documentation)
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) {
    return true;
  }

  return false;
}

/**
 * Returns true if the given IPv4/IPv6 literal falls within loopback, private,
 * link-local (IMDS), CGNAT, multicast, or reserved ranges.
 */
export function isBlockedIpAddress(ip: string): boolean {
  const trimmed = ip.trim().replace(/^\[|\]$/g, "");
  const version = isIP(trimmed);
  if (version === 4) {
    return isBlockedIpv4(trimmed);
  }
  if (version === 6) {
    return isBlockedIpv6(trimmed);
  }
  return true;
}

export interface ValidateErpUrlOptions {
  provider: string;
  purpose?: "api" | "oauth";
  allowBasePath?: boolean;
  skipDnsLookup?: boolean;
}

/**
 * Synchronously validates URL syntax, HTTPS scheme, port, no embedded credentials,
 * and strict per-provider host allowlist. Returns normalized origin (or URL without trailing slash).
 */
export function assertAllowedErpBaseUrlSync(
  rawUrl: string,
  options: Omit<ValidateErpUrlOptions, "skipDnsLookup">,
): string {
  const { provider, purpose = "api", allowBasePath = false } = options;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new SsrfValidationError("Invalid ERP URL format");
  }

  if (parsed.protocol !== "https:") {
    throw new SsrfValidationError(
      `ERP ${purpose} URL must use HTTPS (received ${parsed.protocol})`,
    );
  }

  if (parsed.username || parsed.password) {
    throw new SsrfValidationError(
      "ERP URL must not contain embedded credentials",
    );
  }

  if (parsed.port !== "" && parsed.port !== "443") {
    throw new SsrfValidationError(
      `ERP URL must use standard HTTPS port 443 (received port ${parsed.port})`,
    );
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || isIP(hostname.replace(/^\[|\]$/g, "")) !== 0) {
    throw new SsrfValidationError("ERP URL cannot target raw IP addresses");
  }

  const hostMap =
    purpose === "oauth" ? ERP_ALLOWED_OAUTH_HOSTS : ERP_ALLOWED_API_HOSTS;
  // eslint-disable-next-line security/detect-object-injection
  const allowedHosts = hostMap[provider];
  if (!allowedHosts || !allowedHosts.has(hostname)) {
    throw new SsrfValidationError(
      `Host "${hostname}" is not in the allowlist for ERP provider "${provider}"`,
    );
  }

  if (!allowBasePath) {
    if (
      (parsed.pathname !== "" && parsed.pathname !== "/") ||
      parsed.search !== "" ||
      parsed.hash !== ""
    ) {
      throw new SsrfValidationError(
        "ERP baseUrl must be a clean HTTPS origin without path, query, or fragment",
      );
    }
    return parsed.origin;
  }

  return parsed.toString().replace(/\/+$/, "");
}

/**
 * Validates an ERP outbound URL against the strict HTTPS provider allowlist AND
 * resolves DNS to ensure the target never resolves to loopback, private, or link-local/IMDS IPs.
 */
export async function assertSafeErpOutboundUrl(
  rawUrl: string,
  options: ValidateErpUrlOptions,
): Promise<string> {
  const normalized = assertAllowedErpBaseUrlSync(rawUrl, options);
  if (options.skipDnsLookup) {
    return normalized;
  }

  const hostname = new URL(normalized).hostname;

  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(hostname, { all: true, verbatim: true });
  } catch (err) {
    // Allow mocked-fetch unit tests in offline test environments when the hostname is already strictly allowlisted
    if (process.env.NODE_ENV === "test") {
      return normalized;
    }
    const reason = err instanceof Error ? err.message : "DNS lookup failed";
    throw new SsrfValidationError(
      `Unable to safely resolve ERP host "${hostname}": ${reason}`,
    );
  }

  if (!records || records.length === 0) {
    throw new SsrfValidationError(
      `ERP host "${hostname}" did not resolve to any IP address`,
    );
  }

  for (const record of records) {
    if (isBlockedIpAddress(record.address)) {
      throw new SsrfValidationError(
        `ERP host "${hostname}" resolved to a blocked internal/private IP address (${record.address})`,
      );
    }
  }

  return normalized;
}
