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
 * in full against a coin that already exists, and only its creator wallet can make one.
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
  // Above all the creator: if the venue no longer shows it, anyone could claim the coin.
  const open = report.checks.find((c) => c.status !== 'pass');
  if (open) return problem(422, `${open.title}: ${open.details[0] ?? open.summary}`);

  const saved = await store().getRecord(network, mint);
  // First one wins: a published seal is not replaced.
  if (saved)
    return equalBytes(decodeBundle(saved).signature, bundle.signature)
      ? Response.json({ published: true })
      : problem(409, 'A different record is already published for this address.');
  await store().putRecord(
    network,
    mint,
    encodeBundle({ ...bundle, mint, network, pool: chain.coin.venue === 'meteora' ? chain.coin.curve?.address : undefined }),
  );
  return Response.json({ published: true }, { status: 201 });
}
