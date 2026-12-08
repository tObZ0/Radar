import { lookup as dnsLookup } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";

/**
 * SSRF guard for user-supplied webhook URLs.
 *
 * URL checks run when a channel is saved; address checks run again at connect
 * time through a custom `lookup`, so the socket only ever connects to an
 * address that passed the check (no DNS-rebinding window between check and use).
 */

const blocked = new BlockList();
// IPv4: "this" network, RFC1918, CGNAT, loopback, link-local, IETF protocol
// assignments, documentation, benchmarking, multicast, reserved, broadcast.
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(net, prefix, "ipv4");
// IPv6: unspecified, loopback, unique local (fc00::/7), link-local, site-local (deprecated), multicast, documentation.
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
  ["2001:db8::", 32],
] as const)
  blocked.addSubnet(net, prefix, "ipv6");

const loopback = new BlockList();
loopback.addSubnet("127.0.0.0", 8, "ipv4");
loopback.addAddress("::1", "ipv6");

/** IPv4 address embedded in an IPv4-mapped (::ffff:a.b.c.d), IPv4-compatible or NAT64 (64:ff9b::/96) IPv6 address. */
function embeddedV4(ip: string): string | null {
  const lower = ip.toLowerCase();
  const m = /^(?:::ffff:|::|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (m) return m[1]!;
  // Hex form, e.g. ::ffff:7f00:1 or 64:ff9b::7f00:1
  const h = /^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lower);
  if (h) {
    const a = parseInt(h[1]!, 16);
    const b = parseInt(h[2]!, 16);
    return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
  }
  return null;
}

export interface AddressPolicy {
  /** Permit 127/8 and ::1 (tests only; never enabled in production). */
  allowLoopback?: boolean;
}

/** Returns a reason when the IP must not be contacted, or null when it is a public address. */
export function blockedAddressReason(ip: string, policy: AddressPolicy = {}): string | null {
  const family = isIP(ip);
  if (!family) return "not an IP address";
  const v4 = family === 6 ? embeddedV4(ip) : ip;
  const [addr, type] = v4 ? ([v4, "ipv4"] as const) : ([ip, "ipv6"] as const);
  if (policy.allowLoopback && loopback.check(addr, type)) return null;
  if (blocked.check(addr, type)) return `${ip} is a private, loopback, link-local or reserved address`;
  return null;
}

export class UnsafeUrlError extends Error {
  readonly code = "UNSAFE_URL";
}

export interface UrlPolicy extends AddressPolicy {
  /** Require https: (production). */
  requireHttps?: boolean;
}

/** Static URL validation (scheme, credentials, port, literal IPs and obviously internal names). */
export function validateWebhookUrl(raw: string, policy: UrlPolicy = {}): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new UnsafeUrlError("Not a valid URL");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new UnsafeUrlError("Only http(s) URLs are allowed");
  if (policy.requireHttps && u.protocol !== "https:") throw new UnsafeUrlError("Webhook URLs must use https");
  if (u.username || u.password) throw new UnsafeUrlError("URLs with embedded credentials are not allowed");
  if (raw.length > 2000) throw new UnsafeUrlError("URL is too long");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    const why = blockedAddressReason(host, policy);
    if (why) throw new UnsafeUrlError(`Webhook target not allowed: ${why}`);
  } else {
    const h = host.toLowerCase().replace(/\.$/, "");
    if (!h.includes(".") && !(policy.allowLoopback && h === "localhost")) throw new UnsafeUrlError("Webhook host must be a public domain name");
    if (/(^|\.)(localhost|local|internal|intranet|home\.arpa|localdomain)$/.test(h) && !(policy.allowLoopback && h === "localhost")) throw new UnsafeUrlError("Webhook host must be a public domain name");
  }
  return u;
}

/**
 * dns.lookup replacement that rejects private/reserved results. Every address
 * returned for the name is checked, so a name that resolves to both a public
 * and a private address is refused.
 */
export function guardedLookup(policy: AddressPolicy = {}, resolve: typeof dnsLookup = dnsLookup): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname, { ...options, all: true, verbatim: true }, (err, addresses) => {
      if (err) return callback(err, "", 0);
      const list = (Array.isArray(addresses) ? addresses : []) as { address: string; family: number }[];
      if (!list.length) return callback(Object.assign(new Error(`No addresses for ${hostname}`), { code: "ENOTFOUND" }), "", 0);
      for (const a of list) {
        const why = blockedAddressReason(a.address, policy);
        if (why) return callback(new UnsafeUrlError(`Webhook target not allowed: ${hostname} resolves to ${why}`), "", 0);
      }
      if (options.all) return callback(null, list as never, undefined as never);
      return callback(null, list[0]!.address, list[0]!.family);
    });
  };
}
