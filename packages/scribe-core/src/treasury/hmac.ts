/** HMAC authentication between the web app and the signing service. */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNER_SKEW_MS = 60_000;

export function signerSignature(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export function verifySignerSignature(secret: string, timestamp: string | undefined, signature: string | undefined, body: string, now = Date.now()): boolean {
  if (!timestamp || !signature || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > SIGNER_SKEW_MS) return false;
  const expected = Buffer.from(signerSignature(secret, timestamp, body), "hex");
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}
