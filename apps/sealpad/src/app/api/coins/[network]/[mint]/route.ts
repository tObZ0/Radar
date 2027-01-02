import { isAddress } from '@sealpad/core';
import { isNetwork } from '@/lib/site';
import { problem } from '@/server/http';
import { coinSummary } from '@/server/solana';

export async function GET(_: Request, { params }: { params: Promise<{ network: string; mint: string }> }) {
  const { network, mint } = await params;
  if (!isNetwork(network) || !isAddress(mint)) return problem(400, 'That is not a Solana address.');
  return Response.json(await coinSummary(network, mint), { headers: { 'cache-control': 'no-store' } });
}
