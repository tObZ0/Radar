import "server-only";
import { signerSignature } from "@scribe/core";

export const signerConfigured = () => !!process.env.SIGNER_URL && !!process.env.SIGNER_SHARED_SECRET;

/** Authenticated call to the treasury execution service. The web app never holds keys. */
export async function signerCall<T>(path: "/simulate" | "/execute", payload: { proposalId: string; actor: string }): Promise<T> {
  if (!signerConfigured()) throw new Error("Signing service is not configured (SIGNER_URL, SIGNER_SHARED_SECRET).");
  const body = JSON.stringify(payload);
  const ts = String(Date.now());
  const res = await fetch(`${process.env.SIGNER_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-scribe-timestamp": ts, "x-scribe-signature": signerSignature(process.env.SIGNER_SHARED_SECRET!, ts, body) },
    body,
    signal: AbortSignal.timeout(60_000),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `signer returned ${res.status}`);
  return json;
}

export async function signerHealth(): Promise<{ ok: boolean; enabled?: boolean; address?: string | null; network?: string | null; broadcast?: boolean; error?: string }> {
  if (!process.env.SIGNER_URL) return { ok: false, error: "SIGNER_URL not set" };
  try {
    const r = await fetch(`${process.env.SIGNER_URL}/health`, { signal: AbortSignal.timeout(3000) });
    return (await r.json()) as { ok: boolean };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
