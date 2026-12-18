/**
 * X (Twitter) API v2 publishing with OAuth 1.0a user context (HMAC-SHA1).
 * Credentials come from the environment only; nothing here persists them.
 */
import { createHmac, randomBytes } from "node:crypto";

export type XCredentials = { apiKey: string; apiSecret: string; accessToken: string; accessSecret: string };

export function xCredentialsFromEnv(env: Record<string, string | undefined> = process.env): XCredentials | null {
  const c = { apiKey: env.X_API_KEY, apiSecret: env.X_API_SECRET, accessToken: env.X_ACCESS_TOKEN, accessSecret: env.X_ACCESS_SECRET };
  return c.apiKey && c.apiSecret && c.accessToken && c.accessSecret ? (c as XCredentials) : null;
}

/** RFC 3986 percent-encoding as required by OAuth 1.0a. */
export const pct = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function oauthSignature(method: string, url: string, params: Record<string, string>, consumerSecret: string, tokenSecret: string): string {
  const norm = Object.keys(params)
    .map((k) => [pct(k), pct(params[k]!)] as const)
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  const base = [method.toUpperCase(), pct(url), pct(norm)].join("&");
  return createHmac("sha1", `${pct(consumerSecret)}&${pct(tokenSecret)}`).update(base).digest("base64");
}

export function oauthHeader(method: string, url: string, creds: XCredentials, extraParams: Record<string, string> = {}, nonce = randomBytes(16).toString("hex"), timestamp = Math.floor(Date.now() / 1000).toString()): string {
  const oauth: Record<string, string> = {
    oauth_consumer_key: creds.apiKey,
    oauth_nonce: nonce,
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: timestamp,
    oauth_token: creds.accessToken,
    oauth_version: "1.0",
  };
  const sig = oauthSignature(method, url, { ...oauth, ...extraParams }, creds.apiSecret, creds.accessSecret);
  const all = { ...oauth, oauth_signature: sig };
  return "OAuth " + Object.keys(all).sort().map((k) => `${pct(k)}="${pct(all[k as keyof typeof all])}"`).join(", ");
}

export class XClient {
  constructor(
    private creds: XCredentials,
    private baseUrl = "https://api.x.com",
  ) {}

  /** Verify credentials: GET /2/users/me. */
  async me(): Promise<{ id: string; username: string }> {
    const url = `${this.baseUrl}/2/users/me`;
    const res = await fetch(url, { headers: { authorization: oauthHeader("GET", url, this.creds) } });
    const body = (await res.json().catch(() => ({}))) as { data?: { id: string; username: string }; detail?: string; title?: string };
    if (!res.ok || !body.data) throw new Error(`X API ${res.status}: ${body.detail ?? body.title ?? "verification failed"}`);
    return body.data;
  }

  /** Publish a post. JSON bodies are not part of the OAuth 1.0a signature base string. */
  async post(text: string): Promise<{ id: string }> {
    const url = `${this.baseUrl}/2/tweets`;
    const res = await fetch(url, {
      method: "POST",
      headers: { authorization: oauthHeader("POST", url, this.creds), "content-type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const body = (await res.json().catch(() => ({}))) as { data?: { id: string }; detail?: string; title?: string };
    if (!res.ok || !body.data) {
      const err = new Error(`X API ${res.status}: ${body.detail ?? body.title ?? "publish failed"}`) as Error & { status?: number; retryable?: boolean };
      err.status = res.status;
      err.retryable = res.status === 429 || res.status >= 500;
      throw err;
    }
    return body.data;
  }
}
