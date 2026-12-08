import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import https from "node:https";
import { guardedLookup, UnsafeUrlError, validateWebhookUrl, type UrlPolicy } from "./ssrf";

export const SIGNATURE_HEADER = "X-DNA-Signature";
export const WEBHOOK_TIMEOUT_MS = 10_000;

/** Per-channel signing secret, generated server-side and shown to the user once. */
export const newWebhookSecret = () => "whsec_" + randomBytes(32).toString("base64url");

/** `t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>` */
export function signPayload(secret: string, body: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const v1 = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

/**
 * Reference verifier (what a receiver should do): recompute the HMAC over
 * `<t>.<raw body>`, compare in constant time, and reject stale timestamps.
 */
export function verifySignature(secret: string, body: string, header: string, toleranceSec = 300, now = Math.floor(Date.now() / 1000)): boolean {
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1 || !/^[0-9a-f]{64}$/.test(parts.v1)) return false;
  if (Math.abs(now - t) > toleranceSec) return false;
  const expected = Buffer.from(signPayload(secret, body, t).split("v1=")[1]!, "hex");
  return timingSafeEqual(expected, Buffer.from(parts.v1, "hex"));
}

export class DeliveryError extends Error {
  /** permanent: retrying cannot help (bad config, 4xx, blocked target). */
  constructor(message: string, public permanent = false) {
    super(message);
  }
}

export function webhookPolicy(env: { NODE_ENV?: string; allowLoopback: boolean }): UrlPolicy {
  const production = env.NODE_ENV === "production";
  return { requireHttps: production, allowLoopback: env.allowLoopback && !production };
}

/**
 * POST a JSON body to a webhook. Redirects are not followed (a 3xx is a
 * failure), the connection only goes to addresses that pass the SSRF guard,
 * and the whole request is bounded by a 10 s timeout. The response body is
 * read up to 1 KB for the error message and otherwise discarded.
 */
export function postWebhook(url: string, body: string, headers: Record<string, string>, policy: UrlPolicy, timeoutMs = WEBHOOK_TIMEOUT_MS): Promise<{ status: number }> {
  return new Promise((resolve, reject) => {
    let u: URL;
    try {
      u = validateWebhookUrl(url, policy);
    } catch (e) {
      return reject(new DeliveryError((e as Error).message, true));
    }
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(
      u,
      {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "WalletDNA-Webhook/1", "content-length": Buffer.byteLength(body).toString(), ...headers },
        lookup: guardedLookup(policy),
        agent: false,
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        let snippet = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => {
          if (snippet.length < 1024) snippet += c.slice(0, 1024 - snippet.length);
        });
        res.on("end", () => {
          clearTimeout(hard);
          if (status >= 200 && status < 300) return resolve({ status });
          if (status >= 300 && status < 400) return reject(new DeliveryError(`Webhook responded ${status} (redirects are not followed)`, true));
          const retryable = status === 408 || status === 429 || status >= 500;
          const detail = snippet.replace(/\s+/g, " ").trim().slice(0, 200);
          reject(new DeliveryError(`Webhook responded ${status}${detail ? `: ${detail}` : ""}`, !retryable));
        });
        res.on("error", (e) => reject(new DeliveryError(`Webhook response error: ${e.message}`)));
      },
    );
    // `timeout` only covers socket idleness; bound the whole exchange too.
    const hard = setTimeout(() => req.destroy(new DeliveryError(`Webhook timed out after ${timeoutMs / 1000}s`)), timeoutMs);
    req.on("timeout", () => req.destroy(new DeliveryError(`Webhook timed out after ${timeoutMs / 1000}s`)));
    req.on("error", (e) => {
      clearTimeout(hard);
      if (e instanceof DeliveryError) return reject(e);
      if (e instanceof UnsafeUrlError) return reject(new DeliveryError(e.message, true));
      reject(new DeliveryError(`Webhook request failed: ${(e as NodeJS.ErrnoException).code ?? e.message}`));
    });
    req.end(body);
  });
}
