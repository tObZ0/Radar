import {
  decodeBundle, encodeBundle, equalBytes, isAddress, runChecks, type Bundle,
} from '@sealpad/core';
import { isNetwork } from '@/lib/site';
import { problem, readJson } from '@/server/http';
import { readChain } from '@/server/solana';
import { store } from '@/server/store';

type Context = { params: Promise<{ network: string; mint: string }> };

/** The published file, byte for byte. */
export async function GET(_: Request, { params }: Context) {
  const { network, mint } = await params;
  if (!isNetwork(network) || !isAddress(mint)) return problem(400, 'That is not a Solana address.');
  const saved = await store().getRecord(network, mint);
  if (!saved) return problem(404, 'No record is published for this address.');
  return new Response(saved, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${mint}.sealpad.json"`,
      'access-control-allow-origin': '*',
      'cache-control': 'public, max-age=30',
    },
  });
}

/**
 * Publish. No account is needed: a record is accepted only if it checks out
 * against a coin that already exists, so a stranger can at most publish the true one.
 */
export async function PUT(req: Request, { params }: Context) {
  const { network, mint } = await params;
  if (!isNetwork(network) || !isAddress(mint)) return problem(400, 'That is not a Solana address.');
  let bundle: Bundle;
  try {
    bundle = decodeBundle(JSON.stringify(await readJson(req)) ?? '');
  } catch (e) {
    return problem(400, (e as Error).message);
  }
  const chain = await readChain(network, mint, bundle.pool);
  const report = runChecks({ bundle, mint, chain });
  const failed = report.checks.find((c) => c.status === 'failed');
  if (failed) return problem(422, `${failed.title}: ${failed.summary}`);
  if (chain.kind !== 'found') return problem(503, 'Solana could not be read, so the record was not published. Try again.');

  const saved = await store().getRecord(network, mint);
  if (saved) {
    // First one wins, except that proof from the creator wallet beats none.
    const old = decodeBundle(saved);
    const upgrade = !old.walletSignature && report.walletTie === 'tied';
    if (!upgrade)
      return equalBytes(old.signature, bundle.signature)
        ? Response.json({ published: true })
        : problem(409, 'A different record is already published for this address.');
  }
  await store().putRecord(
    network,
    mint,
    encodeBundle({ ...bundle, mint, network, pool: chain.coin.venue === 'meteora' ? chain.coin.curve?.address : undefined }),
  );
  return Response.json({ published: true }, { status: saved ? 200 : 201 });
}
