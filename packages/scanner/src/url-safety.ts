// Server-side request forgery protection (plan section 14). Every URL the scanner touches,
// including each redirect hop and every subresource, must resolve only to public addresses.
import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";

export type UnsafeUrlCode =
  | "invalid_url"
  | "unsupported_protocol"
  | "credentials_in_url"
  | "blocked_port"
  | "private_address"
  | "unresolvable_host";

export class UnsafeUrlError extends Error {
  readonly code: UnsafeUrlCode;
  constructor(code: UnsafeUrlCode, message: string) {
    super(message);
    this.name = "UnsafeUrlError";
    this.code = code;
  }
}

/**
 * Hosts exempt from the address checks, for scanning local test targets such as the Broken
 * Shop. Set SCAN_HOST_ALLOWLIST to a comma-separated list of hostnames; never in production.
 */
export function hostAllowlistFromEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.SCAN_HOST_ALLOWLIST ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

const ALLOWED_PORTS = new Set(["", "80", "443"]);

/** Parses a user-typed address ("example.com" becomes "https://example.com/"). */
export function parseScanUrl(input: string, allowHosts: readonly string[] = []): URL {
  const trimmed = input.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    throw new UnsafeUrlError("invalid_url", "This is not a valid web address.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError(
      "unsupported_protocol",
      "Only http and https addresses can be scanned.",
    );
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError(
      "credentials_in_url",
      "Addresses with a user name or password are not allowed.",
    );
  }
  if (!ALLOWED_PORTS.has(url.port) && !allowHosts.includes(url.hostname.toLowerCase())) {
    throw new UnsafeUrlError(
      "blocked_port",
      "Only the standard web ports (80 and 443) can be scanned.",
    );
  }
  url.hash = "";
  return url;
}

/** True only for globally routable unicast addresses. */
export function isPublicAddress(ip: string): boolean {
  if (!ipaddr.isValid(ip)) return false;
  let addr = ipaddr.parse(ip);
  if (addr.kind() === "ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress()) {
    addr = (addr as ipaddr.IPv6).toIPv4Address();
  }
  // Everything else (private, loopback, link-local incl. 169.254.169.254, CGNAT, multicast,
  // reserved, 6to4/Teredo tunnels that can embed private IPv4...) is refused.
  return addr.range() === "unicast";
}

function stripBrackets(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
}

/** Resolves a hostname and refuses it unless every address it resolves to is public. */
export async function assertPublicHost(
  hostname: string,
  allowHosts: readonly string[] = [],
): Promise<void> {
  const host = stripBrackets(hostname.toLowerCase());
  if (allowHosts.includes(host)) return;

  if (ipaddr.isValid(host)) {
    if (!isPublicAddress(host)) {
      throw new UnsafeUrlError(
        "private_address",
        "Private and internal addresses cannot be scanned.",
      );
    }
    return;
  }

  let addresses: { address: string }[];
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new UnsafeUrlError("unresolvable_host", `The address ${host} could not be found.`);
  }
  if (addresses.length === 0) {
    throw new UnsafeUrlError("unresolvable_host", `The address ${host} could not be found.`);
  }
  if (!addresses.every((a) => isPublicAddress(a.address))) {
    throw new UnsafeUrlError(
      "private_address",
      "Private and internal addresses cannot be scanned.",
    );
  }
}

/** Full check of a start URL: syntax, protocol, port and resolved addresses. */
export async function assertScannableUrl(
  input: string,
  allowHosts: readonly string[] = [],
): Promise<URL> {
  const url = parseScanUrl(input, allowHosts);
  await assertPublicHost(url.hostname, allowHosts);
  return url;
}

/**
 * Cached per-host decision for the browser's request guard, so a page with 200 requests to
 * the same CDN resolves it once.
 */
export function createHostGuard(allowHosts: readonly string[] = []) {
  const cache = new Map<string, Promise<boolean>>();
  return (hostname: string): Promise<boolean> => {
    const key = hostname.toLowerCase();
    let decision = cache.get(key);
    if (!decision) {
      decision = assertPublicHost(key, allowHosts).then(
        () => true,
        () => false,
      );
      cache.set(key, decision);
    }
    return decision;
  };
}
