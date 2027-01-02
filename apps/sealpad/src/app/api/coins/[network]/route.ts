import { isNetwork } from '@/lib/site';
import { problem } from '@/server/http';
import { screener } from '@/server/solana';

export async function GET(_: Request, { params }: { params: Promise<{ network: string }> }) {
  const { network } = await params;
  if (!isNetwork(network)) return problem(404, 'Unknown network.');
  return Response.json({ coins: await screener(network) });
}
