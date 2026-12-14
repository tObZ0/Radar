import { createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** Private, loopback, link-local and metadata ranges that webhooks may never target. */
export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
}

/** Validates a webhook URL: https only (http allowed for localhost in dev only), public destination. */
export async function checkWebhookUrl(raw: string, opts: { allowInsecureLocal?: boolean } = {}): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("Webhook URL is not a valid URL");
  }
  if (u.username || u.password) throw new Error("Webhook URL must not embed credentials");
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (opts.allowInsecureLocal && local) return u;
  if (u.protocol !== "https:") throw new Error("Webhook URL must use https");
  const addrs = isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error("Webhook host does not resolve");
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("Webhook host resolves to a private or reserved address");
  return u;
}

/** `X-Rune-Signature: t=<unix>,v1=<hex hmac-sha256(secret, "<t>.<body>")>` */
export function signPayload(secret: string, body: string, t = Math.floor(Date.now() / 1000)): string {
  const mac = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${mac}`;
}
