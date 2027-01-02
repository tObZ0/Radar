import { PROGRAMS } from '@sealpad/core';
import { isNetwork, MAINNET_LAUNCH_ENABLED } from '@/lib/site';
import { problem, readJson } from '@/server/http';
import { rpcUrl } from '@/server/solana';

/** Only what the pages use, so this is not an open relay to a paid endpoint. */
const ALLOWED = new Set([
  'getAccountInfo', 'getMultipleAccounts', 'getProgramAccounts', 'getTokenLargestAccounts',
  'getLatestBlockhash', 'getBlockHeight', 'getBalance', 'getMinimumBalanceForRentExemption',
  'simulateTransaction', 'sendTransaction', 'getSignatureStatuses',
]);

export async function POST(req: Request, { params }: { params: Promise<{ network: string }> }) {
  const { network } = await params;
  if (!isNetwork(network)) return problem(404, 'Unknown network.');
  const body = (await readJson(req)) as { id?: unknown; method?: string; params?: unknown[] } | undefined;
  const reject = (message: string) =>
    Response.json({ jsonrpc: '2.0', id: body?.id ?? null, error: { code: -32601, message } });
  if (!body || typeof body.method !== 'string' || !ALLOWED.has(body.method))
    return reject('This method is not available here.');
  if (body.method === 'getProgramAccounts' && body.params?.[0] !== PROGRAMS.meteoraDbc)
    return reject('This program is not available here.');
  if (body.method === 'sendTransaction' && network === 'mainnet' && !MAINNET_LAUNCH_ENABLED)
    return reject('Mainnet launches are turned off.');
  try {
    const res = await fetch(rpcUrl(network), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: body.id ?? 1, method: body.method, params: body.params ?? [] }),
      signal: AbortSignal.timeout(20_000),
    });
    return new Response(await res.text(), {
      status: res.status,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  } catch {
    return problem(502, 'Solana could not be reached.');
  }
}
