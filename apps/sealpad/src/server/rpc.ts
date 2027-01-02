import type { Network, Rpc } from '@sealpad/core';

/** In order of preference. The public mainnet endpoints back each other up; neither serves holder lists reliably. */
export function rpcUrls(network: Network): string[] {
  if (network === 'devnet') return [process.env.SEALPAD_RPC_DEVNET || 'https://api.devnet.solana.com'];
  const own = process.env.SEALPAD_RPC_MAINNET;
  return [...(own ? [own] : []), 'https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'];
}

/** What a busy or restricted endpoint answers, as opposed to an answer about the request itself. */
const unavailable = (status: number, body: { error?: { code?: number; message?: string } }) =>
  status === 429 || status >= 500 || status === 401 || status === 403 || body.error?.code === 429 ||
  /too many|rate limit|request blocked|personal token/i.test(body.error?.message ?? '');

/**
 * One JSON-RPC call, moving on to the next endpoint when one cannot serve it. Sending a
 * signed transaction twice is harmless: Solana runs a signature once.
 */
export async function callSolana(
  urls: string[],
  method: string,
  params: unknown[],
  id: unknown = 1,
  timeoutMs = 15_000,
): Promise<{ status: number; text: string }> {
  let last: { status: number; text: string } | undefined;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      const body = JSON.parse(text) as { error?: { code?: number; message?: string } };
      if (!unavailable(res.status, body)) return { status: res.status, text };
      // Keep the first refusal: it is from the preferred endpoint
      last ??= { status: res.status, text };
    } catch {
      // No answer, or not JSON: try the next one
    }
  }
  if (last) return last;
  throw new Error('Solana could not be reached.');
}

export const rpcFor = (network: Network): Rpc => async <T>(method: string, params: unknown[]) => {
  const { status, text } = await callSolana(rpcUrls(network), method, params);
  const body = JSON.parse(text) as { result?: T; error?: { message?: string } };
  if (body.error) throw new Error(body.error.message ?? 'RPC error');
  if (status !== 200 || body.result === undefined) throw new Error(`RPC HTTP ${status}`);
  return body.result;
};
