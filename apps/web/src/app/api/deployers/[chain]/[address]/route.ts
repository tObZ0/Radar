import { z } from "zod";
import { getClient, getTokenMetadata, withExplorer } from "@radar/core";
import { prisma } from "@radar/db";
import { ok, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";
import { addressParam, chainParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const params = z.object({ chain: chainParam, address: addressParam });

/**
 * GET /api/deployers/:chain/:address — contracts created by an address.
 *   DIRECT         creation tx sent by the address (verified relationship)
 *   FACTORY_TRACE  CREATE/CREATE2 inside a tx traced to the address (explorer internal txs)
 * If the address is itself a contract, its recorded creator is returned too.
 */
export const GET = route<{ chain: string; address: string }>({ rpm: 20 }, async ({ params: p }) => {
  const { chain, address } = params.parse(p);
  const client = getClient(chain);
  const data = await cached(`deployer:${chain.id}:${address}`, 120_000, async () => {
    const { data: raw, provider } = await withExplorer(chain, async (pr) => {
      const [txs, internal, self] = await Promise.all([
        pr.txList(address),
        pr.internalCreates(address).catch(() => []),
        pr.contractInfo(address).catch(() => null),
      ]);
      return { txs, internal, self };
    });
    const direct = raw.txs.items.filter((t) => t.createdContract).map((t) => ({ address: t.createdContract!, txHash: t.hash, blockNumber: t.blockNumber, timestamp: t.timestamp, relation: "DIRECT" as const }));
    const viaFactory = raw.internal.filter((i) => !direct.some((d) => d.address === i.contract)).map((i) => ({ address: i.contract, txHash: i.hash, blockNumber: i.blockNumber, timestamp: i.timestamp, relation: "FACTORY_TRACE" as const }));
    const all = [...direct, ...viaFactory].sort((a, b) => b.blockNumber - a.blockNumber);
    const enriched = await Promise.all(
      all.slice(0, 30).map(async (c) => {
        const token = await getTokenMetadata(chain, client, c.address).catch(() => null);
        const a = c.address.toLowerCase();
        const pools = await prisma.pool.findMany({ where: { chainId: chain.id, OR: [{ token0: a }, { token1: a }] }, select: { address: true, dexId: true, createdAt: true } });
        await prisma.contractDeployment
          .upsert({ where: { chainId_address: { chainId: chain.id, address: a } }, create: { chainId: chain.id, address: a, deployer: address.toLowerCase(), txHash: c.txHash, blockNumber: BigInt(c.blockNumber), timestamp: new Date(c.timestamp * 1000), relation: c.relation, isToken: !!token }, update: { isToken: !!token } })
          .catch(() => {});
        return { ...c, token: token ? { name: token.name, symbol: token.symbol, decimals: token.decimals, totalSupply: token.totalSupply } : null, pools };
      }),
    );
    const symbols = enriched.filter((e) => e.token?.symbol).map((e) => e.token!.symbol!.toUpperCase());
    const repeated = [...new Set(symbols.filter((s, i) => symbols.indexOf(s) !== i))];
    return {
      provider,
      contracts: enriched,
      totalFound: all.length,
      truncated: all.length > 30,
      historyWindowComplete: !raw.txs.nextCursor,
      tokenCount: enriched.filter((e) => e.token).length,
      repeatedSymbols: repeated,
      self: raw.self?.isContract ? { creator: raw.self.creator ?? null, creationTx: raw.self.creationTx ?? null, verified: raw.self.verified } : null,
    };
  });
  return ok(data, { source: data.provider });
});
